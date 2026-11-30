import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { DEFAULT_TEST_EXERCISES } from "@/lib/max-test";

type DB = SupabaseClient<Database>;

/** Tests de un alumno, del más nuevo al más viejo, con sus resultados. */
export async function athleteMaxTests(supabase: DB, athleteId: string) {
  const { data } = await supabase
    .from("max_tests")
    .select("id, tested_on, notes, max_test_results(exercise_id, weight_kg, reps, est_max_kg, exercises(name))")
    .eq("athlete_id", athleteId)
    .order("tested_on", { ascending: false })
    .order("created_at", { ascending: false });
  return (data ?? []).map((t) => ({
    ...t,
    results: t.max_test_results.map((r) => ({ ...r, weight_kg: Number(r.weight_kg), est_max_kg: Number(r.est_max_kg), name: r.exercises?.name ?? "" })),
  }));
}
export type AthleteMaxTest = Awaited<ReturnType<typeof athleteMaxTests>>[number];

/**
 * Lo que necesita el formulario: ejercicios de fuerza de la biblioteca para sumar y las filas
 * de arranque (los básicos de siempre más los que tuvo en tests anteriores, con su último máximo).
 */
export async function maxTestFormData(supabase: DB, orgId: string, tests: AthleteMaxTest[], editing: AthleteMaxTest | null) {
  const { data: lib } = await supabase
    .from("exercises")
    .select("id, name, org_id")
    .or(`org_id.is.null,org_id.eq.${orgId}`)
    .eq("archived", false)
    .in("category", ["fuerza", "potencia"])
    .order("name");
  const library = (lib ?? []).map((e) => ({ id: e.id, name: e.name }));
  const byName = new Map(library.map((e) => [e.name.toLowerCase(), e]));

  // Último máximo de cada ejercicio en tests anteriores al que se carga.
  const prev = new Map<string, { max: number; date: string; name: string }>();
  for (const t of [...tests].reverse()) {
    if (editing && t.tested_on > editing.tested_on) continue;
    if (editing && t.id === editing.id) continue;
    for (const r of t.results) prev.set(r.exercise_id, { max: r.est_max_kg, date: t.tested_on, name: r.name });
  }

  const rows: { id: string; name: string; kg: number | null; reps: number | null; prev: { max: number; date: string } | null }[] = [];
  const push = (id: string, name: string, kg: number | null = null, reps: number | null = null) => {
    if (rows.some((r) => r.id === id)) return;
    const p = prev.get(id);
    rows.push({ id, name, kg, reps, prev: p ? { max: p.max, date: p.date } : null });
  };
  if (editing) for (const r of editing.results) push(r.exercise_id, r.name, r.weight_kg, r.reps);
  for (const n of DEFAULT_TEST_EXERCISES) {
    const e = byName.get(n.toLowerCase());
    if (e) push(e.id, e.name);
  }
  for (const [id, p] of prev) push(id, p.name);
  return { library, rows };
}
