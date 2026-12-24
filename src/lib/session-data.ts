import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** Sesión agendada de un alumno con ejercicios, fotos firmadas y series registradas. */
export async function loadAthleteSession(supabase: SupabaseClient<Database>, scheduledId: string, athleteId: string, orgId: string) {
  // Las tres consultas van juntas (en paralelo): la sesión, las variantes del alumno y los videos propios del entrenador.
  const [{ data: s }, { data: swaps }, { data: own }] = await Promise.all([
    supabase
    .from("scheduled_workouts")
    .select(
      "id, org_id, date, status, started_at, completed_at, duration_min, session_rpe, comment, pain, pain_area, pain_level, programs(name), workouts(name, goal, est_duration_min, intensity_pct, focus, notes, workout_items(id, sort_order, group_label, sets, reps, load, rest_sec, tempo, rpe, notes, exercises(id, name, category, equipment, coaching_cues, instructions, video_url, exercise_media(storage_path, sort_order)))), set_logs(workout_item_id, set_number, reps, load_kg, feel)",
    )
    .eq("id", scheduledId)
    .eq("athlete_id", athleteId)
    .maybeSingle(),
    supabase
      .from("exercise_swaps")
      .select("id, reason, original_exercise_id, replacement:exercises!exercise_swaps_replacement_exercise_id_fkey(id, name, category, equipment, coaching_cues, instructions, video_url, exercise_media(storage_path, sort_order))")
      .eq("athlete_id", athleteId),
    supabase.from("exercise_video_overrides").select("exercise_id, video_url").eq("org_id", orgId),
  ]);
  if (!s || !s.workouts) return null;
  const { items, photoOf } = await decorate(supabase, s.workouts.workout_items, swaps ?? [], own ?? []);
  return { s, w: s.workouts, items, photoOf };
}

const EX_FIELDS = "id, name, category, equipment, coaching_cues, instructions, video_url, exercise_media(storage_path, sort_order)";

type Ex = { id: string; name: string; video_url: string | null; exercise_media: { storage_path: string; sort_order: number }[] };
type SwapRow = { id: string; reason: string; original_exercise_id: string; replacement: Ex | null };

/** Ordena los ejercicios, aplica las variantes del alumno y los videos propios del entrenador, y firma las fotos. */
async function decorate<I extends { sort_order: number; exercises: E | null }, E extends Ex>(
  supabase: SupabaseClient<Database>,
  rawItems: I[],
  swaps: SwapRow[],
  own: { exercise_id: string; video_url: string }[],
) {
  type Swap = { id: string; originalId: string; originalName: string; reason: string };
  const items = [...rawItems].sort((a, b) => a.sort_order - b.sort_order).map((i) => ({ ...i, swap: null as Swap | null }));
  // Variantes que eligió el alumno: muestran el ejercicio de reemplazo en lugar del original.
  if (swaps.length) {
    const byOriginal = new Map(swaps.map((x) => [x.original_exercise_id, x]));
    for (const i of items) {
      const sw = i.exercises ? byOriginal.get(i.exercises.id) : undefined;
      if (sw?.replacement && i.exercises) {
        i.swap = { id: sw.id, originalId: i.exercises.id, originalName: i.exercises.name, reason: sw.reason };
        i.exercises = sw.replacement as E;
      }
    }
  }
  // Si el entrenador puso su propio video para un ejercicio del catálogo, el alumno ve ese.
  if (own.length) {
    const byEx = new Map(own.map((o) => [o.exercise_id, o.video_url]));
    for (const i of items) if (i.exercises && byEx.has(i.exercises.id)) i.exercises = { ...i.exercises, video_url: byEx.get(i.exercises.id)! };
  }
  const first = (i: (typeof items)[number]) => [...(i.exercises?.exercise_media ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0]?.storage_path;
  const photos = items.map(first).filter(Boolean) as string[];
  const signed = photos.length ? (await supabase.storage.from("exercise-media").createSignedUrls(photos, 3600)).data ?? [] : [];
  const urlFor = new Map(signed.map((x) => [x.path, x.signedUrl]));
  const photoOf = (i: (typeof items)[number]) => {
    const p = first(i);
    return p ? urlFor.get(p) ?? null : null;
  };
  return { items, photoOf };
}

/**
 * «Vista alumno» del entrenador: una o varias sesiones (plantilla o copia de un alumno) armadas igual que las ve el alumno.
 * Si es la copia de un alumno, aplica sus variantes y trae sus pesos para calcular los kilos sugeridos.
 */
export async function loadWorkoutPreview(supabase: SupabaseClient<Database>, workoutId: string, orgId: string, athleteId: string | null) {
  const [{ data: w }, { data: swaps }, { data: own }, { data: lifts }, { data: logged }, { data: tests }] = await Promise.all([
    supabase
      .from("workouts")
      .select(`id, name, goal, est_duration_min, intensity_pct, focus, notes, workout_items(id, sort_order, group_label, sets, reps, load, rest_sec, tempo, rpe, notes, exercises(${EX_FIELDS}))`)
      .eq("id", workoutId)
      .maybeSingle(),
    athleteId
      ? supabase.from("exercise_swaps").select(`id, reason, original_exercise_id, replacement:exercises!exercise_swaps_replacement_exercise_id_fkey(${EX_FIELDS})`).eq("athlete_id", athleteId)
      : Promise.resolve({ data: [] }),
    supabase.from("exercise_video_overrides").select("exercise_id, video_url").eq("org_id", orgId),
    athleteId ? supabase.from("lift_records").select("month, lift, weight_kg, reps, updated_at").eq("athlete_id", athleteId) : Promise.resolve({ data: [] }),
    athleteId
      ? supabase
          .from("set_logs")
          .select("exercise_id, est_max_kg, load_kg, logged_at, exercises(name)")
          .eq("athlete_id", athleteId)
          .not("est_max_kg", "is", null)
          .order("logged_at", { ascending: false })
          .limit(400)
      : Promise.resolve({ data: [] }),
    athleteId ? supabase.from("max_test_results").select("exercise_id, weight_kg, reps, est_max_kg, max_tests(tested_on), exercises(name)").eq("athlete_id", athleteId) : Promise.resolve({ data: [] }),
  ]);
  if (!w) return null;
  const { items, photoOf } = await decorate(supabase, w.workout_items, (swaps ?? []) as SwapRow[], own ?? []);
  return { w, items, photoOf, lifts: lifts ?? [], logged: logged ?? [], tests: tests ?? [] };
}

/** Una Rutina Express para el alumno, con sus variantes y los videos propios del entrenador. */
export async function loadExpress(supabase: SupabaseClient<Database>, workoutId: string, athleteId: string, orgId: string) {
  const [{ data: w }, { data: swaps }, { data: own }] = await Promise.all([
    supabase
      .from("workouts")
      .select(`id, name, goal, est_duration_min, express, notes, workout_items(id, sort_order, group_label, sets, reps, load, rest_sec, tempo, rpe, notes, exercises(${EX_FIELDS}))`)
      .eq("id", workoutId)
      .eq("org_id", orgId)
      .not("express", "is", null)
      .maybeSingle(),
    supabase.from("exercise_swaps").select(`id, reason, original_exercise_id, replacement:exercises!exercise_swaps_replacement_exercise_id_fkey(${EX_FIELDS})`).eq("athlete_id", athleteId),
    supabase.from("exercise_video_overrides").select("exercise_id, video_url").eq("org_id", orgId),
  ]);
  if (!w) return null;
  const { items, photoOf } = await decorate(supabase, w.workout_items, (swaps ?? []) as SwapRow[], own ?? []);
  return { w, items, photoOf };
}
