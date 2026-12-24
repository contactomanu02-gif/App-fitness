"use server";
import { revalidatePath } from "next/cache";
import { requireAthlete } from "@/lib/session";
import { todayISO, tzOf } from "@/lib/dates";

/** El alumno hizo hoy una Rutina Express. Solo suma en su historial: no toca el calendario ni el cumplimiento. */
export async function logExpress(workoutId: string): Promise<{ error?: string }> {
  const { supabase, athlete } = await requireAthlete();
  const { error } = await supabase.rpc("log_express", { p_workout: workoutId, p_day: todayISO(undefined, tzOf(athlete)) });
  revalidatePath("/app", "layout");
  return error ? { error: "No se pudo guardar. Revisá tu conexión y probá de nuevo." } : {};
}

export async function undoExpress(workoutId: string): Promise<{ error?: string }> {
  const { supabase, athlete } = await requireAthlete();
  const { error } = await supabase.rpc("undo_express", { p_workout: workoutId, p_day: todayISO(undefined, tzOf(athlete)) });
  revalidatePath("/app", "layout");
  return error ? { error: "No se pudo deshacer. Probá de nuevo." } : {};
}
