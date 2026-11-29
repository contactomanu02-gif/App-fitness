import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { addDays, mondayOf, todayISO } from "@/lib/dates";
import { PHASES, adaptWeeks, buildPlan } from "@/lib/peaking";
import { proposeMoves } from "@/lib/tournament-fit";

export const PLAN_WEEKS = 12;

/** Sesiones que agendó el modo torneo: no se mueven ni se les cambia el % o las series. */
export async function kitWorkoutIds(supabase: SupabaseClient<Database>, athleteId: string): Promise<Set<string>> {
  const { data } = await supabase.from("competition_kits").select("workout_ids").eq("athlete_id", athleteId);
  return new Set((data ?? []).flatMap((k) => k.workout_ids));
}
const DOW: Record<string, number> = { lun: 1, mar: 2, mie: 3, jue: 4, vie: 5, sab: 6, dom: 7 };
export const weekdayNumbers = (days: string[] | null | undefined) => (days ?? []).map((d) => DOW[d]).filter(Boolean);

/**
 * Adapta la planificación del alumno a los torneos que vienen (lo llama el entrenador al
 * cargar, cambiar o borrar un torneo, o con el botón del plan):
 * 1. Las sesiones que caen en días de torneo (o el día antes de uno importante) pasan al día libre más cercano.
 * 2. Cada semana baja el % y las series según la importancia del torneo (solo baja; ver adaptWeeks).
 * Todo guarda lo original: «Volver a la original» lo deshace.
 */
export async function adaptPlan(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  manual: Record<string, number> = {},
): Promise<{ error?: string; moved: number; summary: string }> {
  const today = todayISO();
  const first = mondayOf(today);
  const last = addDays(first, PLAN_WEEKS * 7 - 1);
  const [{ data: athlete }, { data: comps }, { data: sched }, kitIds] = await Promise.all([
    supabase.from("athletes").select("training_days").eq("id", athleteId).maybeSingle(),
    supabase
      .from("calendar_events")
      .select("id, title, start_date, end_date, importance")
      .eq("athlete_id", athleteId)
      .eq("kind", "torneo")
      .gte("end_date", addDays(first, -14))
      .lte("start_date", last),
    supabase.from("scheduled_workouts").select("id, workout_id, date, status, workouts(name)").eq("athlete_id", athleteId).gte("date", today).lte("date", last),
    kitWorkoutIds(supabase, athleteId),
  ]);
  const list = comps ?? [];
  const sessions = (sched ?? []).map((s) => ({ id: s.id, date: s.date, status: s.status, name: s.workouts?.name ?? "Sesión", fixed: kitIds.has(s.workout_id) }));
  const moves = proposeMoves(today, sessions, list, weekdayNumbers(athlete?.training_days)).filter((m) => m.to);
  if (moves.length) {
    const { error } = await supabase.rpc("move_sessions", { p_athlete: athleteId, p_moves: moves.map((m) => ({ id: m.id, date: m.to })) });
    if (error) return { error: "No pudimos mover las sesiones que pisan el torneo.", moved: 0, summary: "" };
  }
  const plan = buildPlan(today, list, PLAN_WEEKS);
  const { error } = await supabase.rpc("apply_week_plan", { p_athlete: athleteId, p_weeks: adaptWeeks(plan.weeks, manual) });
  if (error) return { error: "No pudimos adaptar la planificación.", moved: moves.length, summary: "" };

  const changed = plan.weeks.filter((w) => w.phase !== "carga" && w.phase !== "fuerza");
  const parts: string[] = [];
  if (changed.length)
    parts.push(
      `la planificación se adaptó (${changed
        .slice(0, 4)
        .map((w) => PHASES[w.phase].label.toLowerCase())
        .join(", ")}${changed.length > 4 ? "…" : ""})`,
    );
  else if (list.length) parts.push("el torneo es de rodaje: la planificación sigue igual");
  if (moves.length) parts.push(moves.length === 1 ? "1 sesión pasó a otro día" : `${moves.length} sesiones pasaron a otro día`);
  return { moved: moves.length, summary: parts.join(" y ") };
}
