"use server";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/session";
import { isValidISO, isoDow, todayISO } from "@/lib/dates";
import { adaptPlan } from "@/lib/adapt-plan";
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
