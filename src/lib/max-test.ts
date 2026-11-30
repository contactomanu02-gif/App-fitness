/**
 * Test de máximos (1RM) que toma el entrenador. Con 1 repetición es el máximo real;
 * con 2 a 10 se estima con la calculadora de RM (Wathan), la misma de toda la app.
 * Los resultados mandan sobre los kilos sugeridos hasta que haya algo más nuevo.
 */
import { estimated1RM } from "@/lib/shared/progress";
import type { OwnMaxes } from "@/lib/intensity";

/** Ejercicios que se proponen en cada test (el entrenador puede sumar otros de la biblioteca). */
export const DEFAULT_TEST_EXERCISES = [
  "Sentadilla con barra",
  "Peso muerto con barra",
  "Press plano con barra",
  "Polea al pecho",
  "Hip thrust",
  "Remo sentado en polea",
] as const;

/** Re-test sugerido: cada 6 semanas, que es lo que suele durar un bloque (mesociclo). */
export const RETEST_DAYS = 42;
export const MAX_TEST_REPS = 10;

/** % que se muestran en la tabla de cargas de cada ejercicio. */
export const PCT_TABLE = [50, 60, 65, 70, 75, 80, 85, 90, 95] as const;

const roundTo = (n: number, step: number) => Math.round(n / step) * step;

/** Kilos de cada % del máximo, redondeados a lo que se puede cargar (discos de 1,25 por lado). */
export function pctTable(max: number, step = 2.5) {
  return PCT_TABLE.map((pct) => ({ pct, kg: Math.max(step, roundTo((max * pct) / 100, step)) }));
}

export type TestItem = { exercise_id: string; weight_kg: number; reps: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Formulario del test: ex (ids de los ejercicios en pantalla) con kg_<id> y reps_<id>.
 * Los que quedan sin kilos no se guardan. Sin repeticiones = 1 (máximo real).
 */
export function parseMaxTestForm(form: FormData): { items: TestItem[]; date: string; notes: string } | { error: string } {
  const date = String(form.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Elegí la fecha del test." };
  const items: TestItem[] = [];
  const seen = new Set<string>();
  for (const v of form.getAll("ex")) {
    const id = String(v);
    if (!UUID.test(id) || seen.has(id)) continue;
    seen.add(id);
    const name = String(form.get(`name_${id}`) ?? "Un ejercicio");
    const rawKg = String(form.get(`kg_${id}`) ?? "").trim().replace(",", ".");
    if (!rawKg) continue;
    const kg = Number(rawKg);
    if (!Number.isFinite(kg) || kg <= 0 || kg > 500) return { error: `${name}: los kilos van de 0,5 a 500.` };
    const rawReps = String(form.get(`reps_${id}`) ?? "").trim();
    const reps = rawReps ? Number(rawReps) : 1;
    if (!Number.isInteger(reps) || reps < 1 || reps > MAX_TEST_REPS) return { error: `${name}: las repeticiones van de 1 a ${MAX_TEST_REPS}.` };
    items.push({ exercise_id: id, weight_kg: Math.round(kg * 10) / 10, reps });
  }
  if (!items.length) return { error: "Cargá los kilos de al menos un ejercicio." };
  return { items, date, notes: String(form.get("notes") ?? "").slice(0, 1000) };
}

/** Máximo del test (igual que lo calcula la base). */
export const testMax = (kg: number, reps: number) => estimated1RM(kg, reps);

type ResultRow = {
  exercise_id: string;
  weight_kg: number | string;
  reps: number;
  est_max_kg: number | string;
  max_tests: { tested_on: string } | null;
  exercises?: { name: string } | null;
};

/** Último resultado de test de cada ejercicio, con la misma forma que los kilos que anota el alumno. */
export function testMaxes(rows: ResultRow[]): OwnMaxes {
  const out: OwnMaxes = {};
  const sorted = rows.filter((r) => r.max_tests).sort((a, b) => a.max_tests!.tested_on.localeCompare(b.max_tests!.tested_on));
  for (const r of sorted) {
    out[r.exercise_id] = {
      max: Number(r.est_max_kg),
      kg: Number(r.weight_kg),
      reps: r.reps,
      date: r.max_tests!.tested_on,
      name: r.exercises?.name ?? null,
      source: "test",
    };
  }
  return out;
}

/** Días desde el último test y si ya toca repetirlo. */
export function retestStatus(lastDate: string | null, today: string) {
  if (!lastDate) return { days: null as number | null, due: true, never: true };
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${lastDate}T12:00:00Z`)) / 86_400_000);
  return { days, due: days >= RETEST_DAYS, never: false };
}

/** «hace 3 días», «hace 5 semanas». */
export function agoText(days: number) {
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 14) return `hace ${days} días`;
  if (days < 60) return `hace ${Math.round(days / 7)} semanas`;
  return `hace ${Math.round(days / 30)} meses`;
}

/** Cambio de un test al anterior en el mismo ejercicio (kg y %). */
export function change(prev: number | null | undefined, cur: number) {
  if (!prev) return null;
  const kg = Math.round((cur - prev) * 10) / 10;
  return { kg, pct: Math.round(((cur - prev) / prev) * 100) };
}
