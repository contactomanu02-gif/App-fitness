import { z } from "@/lib/zod";
import { LIFTS, Lift } from "@/lib/shared/progress";

export * from "@/lib/shared/progress";

const kgField = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(String(v).replace(",", "."))),
  z.number({ error: "Poné los kilos con números" }).min(1, "Mínimo 1 kg").max(500, "Máximo 500 kg").nullable(),
);
const repsField = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
  z.number({ error: "Repeticiones de 1 a 30" }).int("Repeticiones de 1 a 30").min(1, "Repeticiones de 1 a 30").max(30, "Repeticiones de 1 a 30").nullable(),
);

/** Formulario de pesos: kg_<lift> y reps_<lift>. Deja afuera los que quedan vacíos. */
export function parseLiftForm(form: Record<string, unknown>) {
  const items: { lift: Lift; weight_kg: number; reps: number }[] = [];
  for (const l of LIFTS) {
    const w = kgField.safeParse(form[`kg_${l.v}`]);
    if (!w.success) return { error: `${l.label}: ${w.error.issues[0].message}` };
    const r = repsField.safeParse(form[`reps_${l.v}`]);
    if (!r.success) return { error: `${l.label}: ${r.error.issues[0].message}` };
    if (w.data === null) continue;
    items.push({ lift: l.v, weight_kg: Math.round(w.data * 10) / 10, reps: r.data ?? 1 });
  }
  if (!items.length) return { error: "Cargá al menos un ejercicio" };
  return { items };
}
