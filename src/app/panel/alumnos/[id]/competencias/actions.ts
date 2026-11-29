"use server";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/session";
import { addDays, isValidISO, isoDow, mondayOf, todayISO } from "@/lib/dates";
import { DAY_TEMPLATE, kitSlots } from "@/lib/tournament";
import { movesForKit } from "@/lib/tournament-fit";
import { adaptPlan, kitWorkoutIds, weekdayNumbers } from "@/lib/adapt-plan";
const refresh = () => {
  revalidatePath("/panel", "layout");
  revalidatePath("/app", "layout");
};

async function ownAthlete(athleteId: string) {
  const ctx = await requireStaff();
  const { data: a } = await ctx.supabase.from("athletes").select("id").eq("id", athleteId).eq("org_id", ctx.org.id).maybeSingle();
  return a ? ctx : null;
}

/** Mueve las sesiones que pisan torneos a los días que aprobó el entrenador. */
export async function moveForTournaments(athleteId: string, moves: { id: string; date: string }[]): Promise<{ error?: string; ok?: string }> {
  const ctx = await ownAthlete(athleteId);
  if (!ctx) return { error: "No encontramos al alumno." };
  const list = (moves ?? []).filter((m) => typeof m?.id === "string" && isValidISO(m.date) && m.date >= todayISO());
  if (!list.length || list.length !== moves.length || list.length > 60) return { error: "Elegí a qué día va cada sesión." };
  const { data: n, error } = await ctx.supabase.rpc("move_sessions", { p_athlete: athleteId, p_moves: list });
  if (error) return { error: "No pudimos mover las sesiones. Probá de nuevo." };
  refresh();
  return { ok: `Listo: ${n === 1 ? "1 sesión movida" : `${n} sesiones movidas`}. La planificación sigue completa.` };
}

/** Corre todo lo pendiente desde una fecha, 1 a 4 semanas para adelante. */
export async function shiftPlan(athleteId: string, from: string, weeks: number): Promise<{ error?: string; ok?: string }> {
  const ctx = await ownAthlete(athleteId);
  if (!ctx) return { error: "No encontramos al alumno." };
  if (!isValidISO(from) || !Number.isInteger(weeks) || weeks < 1 || weeks > 4) return { error: "Elegí desde cuándo y cuántas semanas." };
  const { data: n, error } = await ctx.supabase.rpc("shift_plan", { p_athlete: athleteId, p_from: from, p_days: weeks * 7 });
  if (error) return { error: "No pudimos correr la planificación. Probá de nuevo." };
  refresh();
  if (!n) return { ok: "No había sesiones pendientes desde esa fecha." };
  return { ok: `Listo: ${n === 1 ? "1 sesión se corrió" : `${n} sesiones se corrieron`} ${weeks === 1 ? "una semana" : `${weeks} semanas`}. No se perdió ninguna.` };
}

/** Vuelve a la planificación original: días, % y series de lo que sigue pendiente. */
export async function restorePlan(athleteId: string): Promise<{ error?: string; ok?: string }> {
  const ctx = await ownAthlete(athleteId);
  if (!ctx) return { error: "No encontramos al alumno." };
  const { data: n, error } = await ctx.supabase.rpc("restore_plan", { p_athlete: athleteId });
  if (error) return { error: "No pudimos volver a la planificación original." };
  refresh();
  return { ok: n ? "Listo: la planificación volvió a como estaba antes de los torneos." : "No había cambios para deshacer." };
}

/** Cambia la importancia (1 a 5) de un torneo desde el plan. */
export async function setImportance(eventId: string, importance: number) {
  const { supabase, org } = await requireStaff();
  if (!Number.isInteger(importance) || importance < 1 || importance > 5) return { error: "Importancia inválida." };
  const { data: ev, error } = await supabase
    .from("calendar_events")
    .update({ importance })
    .eq("id", eventId)
    .eq("org_id", org.id)
    .eq("kind", "torneo")
    .select("athlete_id")
    .maybeSingle();
  if (error || !ev) return { error: "No pudimos guardar la importancia." };
  // Cambió la importancia: la planificación se vuelve a adaptar.
  const r = await adaptPlan(supabase, ev.athlete_id);
  refresh();
  return r.error ? { error: r.error } : {};
}

export type ApplyInput = {
  /** % que el entrenador cambió a mano, por semana (lunes). */
  manual: Record<string, number>;
  activation: { templateId: string; dates: string[] } | null;
};

/** El entrenador aprueba el plan: % por semana en las sesiones pendientes y activaciones el día antes. */
export async function applyPlan(athleteId: string, input: ApplyInput): Promise<{ error?: string; ok?: string }> {
  const { supabase, org } = await requireStaff();
  const manual = Object.fromEntries(
    Object.entries(input.manual ?? {}).filter(([d, p]) => isValidISO(d) && Number.isInteger(p) && p >= 1 && p <= 150),
  );
  if (Object.keys(manual).length !== Object.keys(input.manual ?? {}).length || Object.keys(manual).length > 30)
    return { error: "Revisá los % de cada semana (entre 1 y 150)." };
  const { data: a } = await supabase.from("athletes").select("id").eq("id", athleteId).eq("org_id", org.id).maybeSingle();
  if (!a) return { error: "No encontramos al alumno." };

  const r = await adaptPlan(supabase, athleteId, manual);
  if (r.error) return { error: r.error };

  let added = 0;
  if (input.activation?.templateId) {
    const today = todayISO();
    const dates = [...new Set(input.activation.dates)].filter((d) => isValidISO(d) && d >= today).slice(0, 20);
    // Si ese día ya tenía sesiones pendientes, se reemplazan por la activación (la plantilla queda).
    const { data: busy } = dates.length
      ? await supabase.from("scheduled_workouts").select("workout_id, date, status").eq("athlete_id", athleteId).in("date", dates)
      : { data: [] };
    const done = new Set((busy ?? []).filter((b) => b.status !== "planned").map((b) => b.date));
    const replace = (busy ?? []).filter((b) => b.status === "planned").map((b) => b.workout_id);
    if (replace.length) await supabase.from("workouts").delete().in("id", replace).eq("athlete_id", athleteId);
    for (const d of dates) {
      if (done.has(d)) continue; // ya entrenó ese día: no se toca
      const { error: e } = await supabase.rpc("assign_workout", {
        p_workout: input.activation.templateId,
        p_athletes: [athleteId],
        p_start: d,
        p_weekdays: [isoDow(d)],
        p_weeks: 1,
      });
      if (e) return { error: "Se adaptó la planificación, pero no pudimos agendar las activaciones." };
      added++;
    }
  }
  revalidatePath("/panel", "layout");
  revalidatePath("/app", "layout");
  const parts = [r.summary || "la planificación quedó como la armaste (no hay torneos cerca)"];
  if (added) parts.push(`${added} ${added === 1 ? "activación agendada" : "activaciones agendadas"}`);
  return { ok: `Listo: ${parts.join(" y ")}.` };
}

export type KitInput = {
  eventId: string;
  preDays: number | null;
  pre: string | null;
  day: string | null;
  post: string | null;
  tips: string[];
};

const uuidOrNull = (v: string | null) => (v && /^[0-9a-f-]{36}$/.test(v) ? v : null);

/** El entrenador aprueba el modo torneo de una competencia: recién ahí el alumno lo ve. */
export async function approveKit(athleteId: string, input: KitInput): Promise<{ error?: string; ok?: string }> {
  const { supabase, org } = await requireStaff();
  const { data: ev } = await supabase
    .from("calendar_events")
    .select("id, start_date, end_date")
    .eq("id", input.eventId)
    .eq("athlete_id", athleteId)
    .eq("org_id", org.id)
    .eq("kind", "torneo")
    .maybeSingle();
  if (!ev) return { error: "No encontramos el torneo." };
  const pre = uuidOrNull(input.pre);
  const day = uuidOrNull(input.day);
  const post = uuidOrNull(input.post);
  const tips = input.tips.map((t) => String(t).trim().slice(0, 200)).filter(Boolean).slice(0, 8);
  if (!pre && !day && !post && !tips.length) return { error: "Elegí al menos una sesión o dejá algún consejo." };
  const preDays = pre ? (input.preDays === 3 ? 3 : 2) : null;

  // Las sesiones de la planificación que caen en esos días pasan a un día libre de la semana (no se pierden).
  const today = todayISO();
  const slots = kitSlots(ev, { preDays, pre: !!pre, day: !!day, post: !!post }).filter((x) => x.date >= today);
  let moved = 0;
  let replaced = 0;
  if (slots.length) {
    const from = slots[0].date;
    const to = slots.at(-1)!.date;
    const [{ data: athlete }, { data: sched }, { data: comps }, kitIds] = await Promise.all([
      supabase.from("athletes").select("training_days").eq("id", athleteId).maybeSingle(),
      supabase.from("scheduled_workouts").select("id, workout_id, date, status").eq("athlete_id", athleteId).gte("date", addDays(mondayOf(from), 0)).lte("date", addDays(mondayOf(to), 6)),
      supabase.from("calendar_events").select("id, title, start_date, end_date, importance").eq("athlete_id", athleteId).eq("kind", "torneo").gte("end_date", addDays(from, -7)).lte("start_date", addDays(to, 7)),
      kitWorkoutIds(supabase, athleteId),
    ]);
    // Las del mismo modo torneo se rehacen: no cuentan.
    const { data: own } = await supabase.from("competition_kits").select("workout_ids").eq("event_id", input.eventId).maybeSingle();
    const mine = new Set(own?.workout_ids ?? []);
    const sessions = (sched ?? [])
      .filter((s) => !mine.has(s.workout_id))
      .map((s) => ({ id: s.id, date: s.date, status: s.status, name: "", fixed: kitIds.has(s.workout_id) }));
    const moves = movesForKit(today, sessions, slots.map((x) => x.date), comps ?? [], weekdayNumbers(athlete?.training_days));
    const ok = moves.filter((m) => m.to);
    replaced = moves.length - ok.length;
    if (ok.length) {
      const { data: n, error } = await supabase.rpc("move_sessions", { p_athlete: athleteId, p_moves: ok.map((m) => ({ id: m.id, date: m.to })) });
      if (error) return { error: "No pudimos acomodar las sesiones de esos días. Probá de nuevo." };
      moved = n ?? 0;
    }
  }

  const { data: n, error } = await supabase.rpc("approve_competition_kit", {
    p_event: input.eventId,
    p_pre_days: preDays as number,
    p_pre: pre as string,
    p_day: day as string,
    p_post: post as string,
    p_tips: tips,
  });
  if (error) return { error: error.message.includes("past") ? "Ese torneo ya pasó." : "No pudimos aprobar el modo torneo. Probá de nuevo." };
  revalidatePath("/panel", "layout");
  revalidatePath("/app", "layout");
  const count = n ?? 0;
  const extra = [
    moved ? ` ${moved === 1 ? "1 sesión de su planificación pasó" : `${moved} sesiones de su planificación pasaron`} a otro día de esa semana.` : "",
    replaced ? ` ${replaced === 1 ? "1 sesión no tenía" : `${replaced} sesiones no tenían`} lugar esa semana y se cambió por la del modo torneo.` : "",
  ].join("");
  return {
    ok: count
      ? `Modo torneo aprobado: ${count} ${count === 1 ? "sesión agendada" : "sesiones agendadas"}${tips.length ? " y los consejos del día" : ""}. Ya lo ve en su app.${extra}`
      : `Modo torneo aprobado. Ya ve los consejos en su app.${extra}`,
  };
}

/** Saca el modo torneo: borra lo pendiente que había agendado y los consejos. */
export async function removeKit(athleteId: string, eventId: string): Promise<{ error?: string; ok?: string }> {
  const { supabase, org } = await requireStaff();
  const { data: ev } = await supabase.from("calendar_events").select("id").eq("id", eventId).eq("athlete_id", athleteId).eq("org_id", org.id).maybeSingle();
  if (!ev) return { error: "No encontramos el torneo." };
  const { error } = await supabase.rpc("remove_competition_kit", { p_event: eventId });
  if (error) return { error: "No pudimos sacarlo. Probá de nuevo." };
  revalidatePath("/panel", "layout");
  revalidatePath("/app", "layout");
  return { ok: "Listo: sacamos el modo torneo de ese torneo." };
}

/** Crea en la biblioteca la sesión modelo de activación para el día del torneo. */
export async function createDayTemplate(): Promise<{ error?: string; id?: string; name?: string }> {
  const { supabase, org } = await requireStaff();
  const { data: existing } = await supabase
    .from("workouts")
    .select("id, name")
    .eq("org_id", org.id)
    .is("program_id", null)
    .is("athlete_id", null)
    .eq("name", DAY_TEMPLATE.nombre)
    .maybeSingle();
  if (existing) return existing;
  const names = [...new Set(DAY_TEMPLATE.items.map((i) => i.name))];
  const { data: lib } = await supabase
    .from("exercises")
    .select("id, name, org_id")
    .or(`org_id.is.null,org_id.eq.${org.id}`)
    .eq("archived", false)
    .in("name", names);
  const ids = new Map<string, string>();
  for (const e of lib ?? []) if (!ids.has(e.name.toLowerCase()) || e.org_id) ids.set(e.name.toLowerCase(), e.id);
  const missing = names.filter((n) => !ids.has(n.toLowerCase()));
  if (missing.length) return { error: `Faltan en la biblioteca: ${missing.join(", ")}.` };
  const { data: res, error } = await supabase.rpc("import_routine", {
    p_org: org.id,
    p_data: {
      tipo: "sesion",
      nombre: DAY_TEMPLATE.nombre,
      objetivo: DAY_TEMPLATE.objetivo,
      duracion_min: DAY_TEMPLATE.duracion_min,
      notas: DAY_TEMPLATE.notas,
      items: DAY_TEMPLATE.items.map((i) => ({ exercise_id: ids.get(i.name.toLowerCase()), group_label: i.group_label, sets: i.sets, reps: i.reps, notes: i.notes })),
    } as never,
  });
  if (error || !res) return { error: "No pudimos crear la sesión. Probá de nuevo." };
  const id = (res as { id: string }).id;
  await supabase.from("workouts").update({ tags: DAY_TEMPLATE.tags }).eq("id", id);
  revalidatePath("/panel/rutinas", "layout");
  return { id, name: DAY_TEMPLATE.nombre };
}
