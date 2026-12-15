"use server";
import { revalidatePath } from "next/cache";
import { requireAthlete } from "@/lib/session";
import { injurySchema } from "@/lib/athletes";
import { pushToStaff } from "@/lib/push";
import { finishMessage, injuryMessage, liftsMessage, swapMessage } from "@/lib/push-messages";
import { fullName } from "@/lib/utils";
import { rankAlternatives } from "@/lib/shared/movement-patterns";

export async function reportInjury(_: { error?: string; ok?: number } | undefined, form: FormData) {
  const { supabase, athlete, user } = await requireAthlete();
  const parsed = injurySchema.safeParse({ ...Object.fromEntries(form), status: "activa" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { error } = await supabase
    .from("injuries")
    .insert({ ...parsed.data, athlete_id: athlete.id, org_id: athlete.org_id, created_by: user.id });
  if (error) return { error: "No pudimos guardar el aviso. Probá de nuevo." };
  await pushToStaff(athlete.org_id, injuryMessage({ athleteName: fullName(athlete), athleteId: athlete.id, area: parsed.data.body_area }));
  revalidatePath("/app", "layout");
  return { ok: Date.now() };
}

import { eventSchema } from "@/lib/calendar";

export type EventState = { error?: string; ok?: string } | undefined;

/** El alumno carga o edita sus propios torneos, viajes y descansos. */
export async function saveMyEvent(eventId: string | null, _: EventState, form: FormData): Promise<EventState> {
  const { supabase, athlete } = await requireAthlete();
  const parsed = eventSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { error } = eventId
    ? await supabase.from("calendar_events").update(parsed.data).eq("id", eventId)
    : await supabase.from("calendar_events").insert({ ...parsed.data, athlete_id: athlete.id, org_id: athlete.org_id });
  if (error) return { error: "No pudimos guardar el evento." };
  revalidatePath("/app", "layout");
  return { ok: "Guardado" };
}

export async function deleteMyEvent(id: string) {
  const { supabase } = await requireAthlete();
  await supabase.from("calendar_events").delete().eq("id", id);
  revalidatePath("/app", "layout");
}

// ---------------------------------------------------------------- entrenar

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailConfigured, painEmail, sendEmail } from "@/lib/email";
import { finishSchema } from "@/lib/tracking";
import { parseSessionLoads } from "@/lib/intensity";
import { siteUrl } from "@/lib/utils";

export async function startSession(scheduledId: string) {
  const { supabase } = await requireAthlete();
  await supabase.rpc("start_session", { p_scheduled: scheduledId });
}

export async function logSet(scheduledId: string, itemId: string, set: number, reps: number | null, load: number | null, done: boolean) {
  const { supabase } = await requireAthlete();
  const { error } = await supabase.rpc("log_set", {
    p_scheduled: scheduledId,
    p_item: itemId,
    p_set: set,
    p_reps: reps as number,
    p_load: load as number,
    p_done: done,
  });
  return error ? { error: "No se pudo guardar la serie. Revisá tu conexión." } : {};
}

export type FinishState = { error?: string } | undefined;

export async function finishSession(scheduledId: string, _: FinishState, form: FormData): Promise<FinishState> {
  const { supabase, athlete } = await requireAthlete();
  const parsed = finishSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const f = parsed.data;
  const { data: sw } = await supabase.from("scheduled_workouts").select("workouts(name, est_duration_min, intensity_pct, workout_items(id, reps))").eq("id", scheduledId).maybeSingle();
  // Kilos que anotó en cada ejercicio: con eso se recalculan sus kilos sugeridos.
  if (f.status !== "skipped" && [...form.keys()].some((k) => k.startsWith("kg_"))) {
    const loads = parseSessionLoads(Object.fromEntries(form), sw?.workouts?.workout_items ?? [], sw?.workouts?.intensity_pct ?? null);
    if (loads.items.length) {
      // Si los kilos fallan, la sesión se guarda igual (lo importante es que quede registrada).
      const { error: e } = await supabase.rpc("save_session_loads", { p_scheduled: scheduledId, p_items: loads.items as never });
      if (e) console.error("save_session_loads", scheduledId, e.message);
    }
  }
  // Cierre en un toque («Terminé» o desde el inicio): sin minutos, van los previstos de la sesión.
  const duration = f.status === "skipped" ? null : (f.duration ?? sw?.workouts?.est_duration_min ?? null);
  const { error } = await supabase.rpc("finish_session", {
    p_scheduled: scheduledId,
    p_status: f.status,
    p_duration: duration as number,
    p_rpe: f.rpe as number,
    p_comment: f.comment ?? "",
    p_pain: f.pain,
    p_pain_area: f.pain_area as string,
    p_pain_level: f.pain_level as number,
  });
  if (error) return { error: "No pudimos guardar. Probá de nuevo." };
  await Promise.all([
    f.pain ? notifyPain(scheduledId, athlete.org_id) : null,
    pushToStaff(
      athlete.org_id,
      finishMessage({
        athleteName: fullName(athlete),
        athleteId: athlete.id,
        workout: sw?.workouts?.name ?? "la sesión",
        status: f.status,
        rpe: f.rpe,
        pain: f.pain,
        painArea: f.pain_area,
        comment: f.comment ?? "",
      }),
    ),
  ]);
  revalidatePath("/app", "layout");
  // Vuelve al inicio con un mensaje de felicitación (o de aliento si no pudo)
  redirect(`/app?listo=${f.status}&s=${scheduledId}`);
}

export type QuickState = { error?: string; ok?: boolean } | undefined;

/**
 * Marcar desde el inicio una sesión que quedó sin registrar («Te quedó sin marcar»): completa o
 * una parte, con los minutos previstos. No redirige: la tarjeta festeja en el lugar.
 */
export async function quickFinish(scheduledId: string, status: "done" | "partial"): Promise<QuickState> {
  const { supabase, athlete } = await requireAthlete();
  if (status !== "done" && status !== "partial") return { error: "Estado inválido" };
  const { data: sw } = await supabase.from("scheduled_workouts").select("status, workouts(name, est_duration_min)").eq("id", scheduledId).eq("athlete_id", athlete.id).maybeSingle();
  if (!sw) return { error: "No encontramos esa sesión." };
  const { error } = await supabase.rpc("finish_session", {
    p_scheduled: scheduledId,
    p_status: status,
    p_duration: (sw.workouts?.est_duration_min ?? null) as number,
    p_rpe: null as unknown as number,
    p_comment: "",
    p_pain: false,
    p_pain_area: null as unknown as string,
    p_pain_level: null as unknown as number,
  });
  if (error) return { error: "No pudimos guardar. Probá de nuevo." };
  await pushToStaff(
    athlete.org_id,
    finishMessage({ athleteName: fullName(athlete), athleteId: athlete.id, workout: sw.workouts?.name ?? "la sesión", status, rpe: null, pain: false, painArea: null, comment: "" }),
  );
  revalidatePath("/app", "layout");
  return { ok: true };
}

export type DetailsState = { error?: string; ok?: number } | undefined;

/**
 * Lo opcional que suma después de guardar (esfuerzo, minutos, molestia, comentario), sin cambiar
 * cómo le fue. Al entrenador solo le llega aviso si cuenta una molestia o deja un comentario nuevo.
 */
export async function addSessionDetails(scheduledId: string, _: DetailsState, form: FormData): Promise<DetailsState> {
  const { supabase, athlete } = await requireAthlete();
  const { data: cur } = await supabase
    .from("scheduled_workouts")
    .select("status, duration_min, session_rpe, comment, pain, pain_area, pain_level, workouts(name)")
    .eq("id", scheduledId)
    .eq("athlete_id", athlete.id)
    .maybeSingle();
  if (!cur || (cur.status !== "done" && cur.status !== "partial")) return { error: "Esta sesión no está marcada como hecha." };
  const raw = Object.fromEntries(form);
  const has = (k: string) => k in raw;
  const parsed = finishSchema.safeParse({
    status: cur.status,
    duration: has("duration") ? raw.duration : (cur.duration_min ?? ""),
    rpe: has("rpe") ? raw.rpe : (cur.session_rpe ?? ""),
    comment: has("comment") ? raw.comment : (cur.comment ?? ""),
    pain: has("pain") ? raw.pain : cur.pain,
    pain_area: has("pain") ? raw.pain_area : (cur.pain_area ?? ""),
    pain_level: has("pain") ? raw.pain_level : (cur.pain_level ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const f = parsed.data;
  const { error } = await supabase.rpc("finish_session", {
    p_scheduled: scheduledId,
    p_status: f.status,
    p_duration: f.duration as number,
    p_rpe: f.rpe as number,
    p_comment: f.comment ?? "",
    p_pain: f.pain,
    p_pain_area: f.pain_area as string,
    p_pain_level: f.pain_level as number,
  });
  if (error) return { error: "No pudimos guardar. Probá de nuevo." };
  const newPain = f.pain && !cur.pain;
  const newComment = !!f.comment && f.comment !== (cur.comment ?? "");
  if (newPain || newComment) {
    await Promise.all([
      newPain ? notifyPain(scheduledId, athlete.org_id) : null,
      pushToStaff(
        athlete.org_id,
        finishMessage({
          athleteName: fullName(athlete),
          athleteId: athlete.id,
          workout: cur.workouts?.name ?? "la sesión",
          status: f.status,
          rpe: f.rpe,
          pain: f.pain,
          painArea: f.pain_area,
          comment: f.comment ?? "",
        }),
      ),
    ]);
  }
  revalidatePath("/app", "layout");
  return { ok: Date.now() };
}

export async function reopenSession(scheduledId: string) {
  const { supabase } = await requireAthlete();
  await supabase.rpc("reopen_session", { p_scheduled: scheduledId });
  revalidatePath("/app", "layout");
}

/** Avisa por email a los entrenadores del espacio cuando un alumno reporta dolor (si el email está configurado). */
async function notifyPain(scheduledId: string, orgId: string) {
  if (!emailConfigured()) return;
  const admin = createAdminClient();
  const [{ data: alert }, { data: staff }] = await Promise.all([
    admin.from("alerts").select("message, athlete_id").eq("scheduled_id", scheduledId).eq("kind", "pain").maybeSingle(),
    admin.from("memberships").select("user_id").eq("org_id", orgId).in("role", ["owner", "coach"]),
  ]);
  if (!alert || !staff?.length) return;
  const { data: profiles } = await admin.from("profiles").select("email").in("id", staff.map((m) => m.user_id));
  const mail = painEmail({ message: alert.message, link: `${siteUrl()}/panel/alumnos/${alert.athlete_id}` });
  await Promise.all((profiles ?? []).map((p) => (p.email ? sendEmail({ to: p.email, ...mail }) : null)));
}

// ---------- Variantes: "no puedo hacer este ejercicio" ----------

export type Alternative = { id: string; name: string; category: string; equipment: string[] };

/**
 * Ejercicios para reemplazar uno: mismo patrón de movimiento (sentadilla → otro de rodilla,
 * press plano → otro empuje horizontal), nunca de otra parte del cuerpo. Ver movement-patterns.ts.
 */
export async function getAlternatives(exerciseId: string, q: string, scheduledId?: string): Promise<Alternative[]> {
  const { supabase } = await requireAthlete();
  const cols = "id, name, category, equipment, muscle_groups, unilateral";
  const [{ data: ex }, { data: all }, { data: sch }, { data: swaps }] = await Promise.all([
    supabase.from("exercises").select(cols).eq("id", exerciseId).maybeSingle(),
    supabase.from("exercises").select(cols).eq("archived", false).limit(1000),
    scheduledId
      ? supabase.from("scheduled_workouts").select("workouts(workout_items(exercise_id))").eq("id", scheduledId).maybeSingle()
      : Promise.resolve({ data: null }),
    // RLS: el alumno solo ve sus propias variantes
    scheduledId ? supabase.from("exercise_swaps").select("original_exercise_id, replacement_exercise_id") : Promise.resolve({ data: null }),
  ]);
  if (!ex) return [];
  // No ofrecer lo que ya está en la sesión (ni las variantes que el alumno ya eligió para esa sesión)
  const inSession = new Set((sch?.workouts?.workout_items ?? []).map((i) => i.exercise_id));
  for (const s of swaps ?? []) if (inSession.has(s.original_exercise_id)) inSession.add(s.replacement_exercise_id);
  const term = q.trim().slice(0, 60);
  return rankAlternatives(ex, all ?? [], { limit: term ? 20 : 12, term, exclude: inSession }).map(({ id, name, category, equipment }) => ({ id, name, category, equipment }));
}

export async function reportExercise(scheduledId: string, itemId: string, reason: string, replacementId: string | null, note: string) {
  const { supabase, athlete } = await requireAthlete();
  const { error } = await supabase.rpc("report_exercise", {
    p_scheduled: scheduledId,
    p_item: itemId,
    p_reason: reason,
    p_replacement: replacementId as string,
    p_note: note.slice(0, 300),
  });
  if (error) return { error: "No pudimos guardar el cambio. Probá de nuevo." };
  const { data: alert } = await createAdminClient()
    .from("alerts")
    .select("message")
    .eq("athlete_id", athlete.id)
    .in("kind", ["swap", "missing"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  await pushToStaff(athlete.org_id, swapMessage({ athleteName: fullName(athlete), athleteId: athlete.id, replaced: Boolean(replacementId), detail: alert?.message ?? "" }));
  revalidatePath("/app", "layout");
  return {};
}

export async function clearMySwap(swapId: string) {
  const { supabase } = await requireAthlete();
  const { error } = await supabase.rpc("clear_my_swap", { p_swap: swapId });
  if (error) return { error: "No pudimos volver al ejercicio original." };
  revalidatePath("/app", "layout");
  return {};
}

// ---------- Progreso: control mensual de pesos y desafíos ----------

import { monthStart, parseLiftForm } from "@/lib/progress";
import { todayISO, tzOf } from "@/lib/dates";

export type LiftsState = { error?: string; ok?: number } | undefined;

export async function saveMyLifts(_: LiftsState, form: FormData): Promise<LiftsState> {
  const { supabase, athlete } = await requireAthlete();
  const parsed = parseLiftForm(Object.fromEntries(form));
  if ("error" in parsed) return { error: parsed.error };
  const { error } = await supabase.rpc("save_my_lifts", { p_athlete: athlete.id, p_month: monthStart(todayISO(undefined, tzOf(athlete))), p_items: parsed.items });
  if (error) return { error: "No pudimos guardar tus pesos. Probá de nuevo." };
  await pushToStaff(athlete.org_id, liftsMessage({ athleteName: fullName(athlete), athleteId: athlete.id }));
  revalidatePath("/app", "layout");
  return { ok: Date.now() };
}

export async function logChallenge(challengeId: string) {
  const { supabase, athlete } = await requireAthlete();
  const { error } = await supabase.rpc("log_challenge", { p_challenge: challengeId, p_day: todayISO(undefined, tzOf(athlete)) });
  revalidatePath("/app", "layout");
  return error ? { error: "No se pudo marcar. Revisá tu conexión." } : {};
}

export async function undoChallenge(challengeId: string) {
  const { supabase } = await requireAthlete();
  await supabase.rpc("undo_challenge", { p_challenge: challengeId });
  revalidatePath("/app", "layout");
}

// ---------- Hora local ----------

/** Guarda la zona horaria del celular del alumno (la usa la app para saber qué día es «hoy» para él). */
export async function syncTimezone(tz: string) {
  if (typeof tz !== "string" || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz) || tz.length > 64) return { ok: false };
  const { supabase, athlete } = await requireAthlete();
  if (athlete.timezone === tz) return { ok: true, changed: false };
  const { error } = await supabase.rpc("set_my_timezone", { p_tz: tz });
  if (error) return { ok: false };
  revalidatePath("/app", "layout");
  return { ok: true, changed: true };
}
