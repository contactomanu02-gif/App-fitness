import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { addDays, mondayOf } from "@/lib/dates";
import { loadWarnings, weeklyLoad, type LoadSession } from "@/lib/weekly-load";

/** Carga semanal de un alumno: `back` semanas atrás, la actual y `ahead` adelante, con sus torneos. */
export async function loadWeeklyLoad(supabase: SupabaseClient<Database>, athleteId: string, today: string, back = 6, ahead = 10) {
  const from = addDays(mondayOf(today), -7 * back);
  const to = addDays(mondayOf(today), 7 * (ahead + 1) - 1);
  const [{ data: rows }, { data: comps }] = await Promise.all([
    supabase
      .from("scheduled_workouts")
      .select("date, status, session_rpe, duration_min, workouts(intensity_pct, est_duration_min, workout_items(sets))")
      .eq("athlete_id", athleteId)
      .gte("date", from)
      .lte("date", to)
      .order("date"),
    supabase
      .from("calendar_events")
      .select("id, title, start_date, end_date, importance")
      .eq("athlete_id", athleteId)
      .eq("kind", "torneo")
      .lte("start_date", to)
      .gte("end_date", from)
      .order("start_date"),
  ]);
  const sessions: LoadSession[] = (rows ?? [])
    .filter((r) => r.workouts)
    .map((r) => ({
      date: r.date,
      status: r.status,
      pct: r.workouts!.intensity_pct,
      sets: r.workouts!.workout_items.reduce((n, i) => n + (i.sets ?? 0), 0),
      rpe: r.session_rpe,
      minutes: r.duration_min,
      plannedMinutes: r.workouts!.est_duration_min,
    }));
  const weeks = weeklyLoad(today, sessions, comps ?? [], back, ahead);
  return { weeks, warnings: loadWarnings(today, weeks) };
}
