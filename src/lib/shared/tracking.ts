// Parte de "tracking" que se puede usar en el navegador: sin zod, para que la app pese menos en el celular.
// Las validaciones de formularios (zod) quedan en src/lib/tracking.ts, que además re-exporta todo esto.

export const FINISH_STATUS = [
  { v: "done", label: "Sí, lo hice completo" },
  { v: "partial", label: "Hice una parte" },
  { v: "skipped", label: "No pude entrenar" },
] as const;

export const RPE_HINT: Record<number, string> = {
  1: "Muy fácil",
  3: "Fácil",
  5: "Moderado",
  7: "Duro",
  9: "Muy duro",
  10: "Máximo",
};

/** Valores iniciales de una serie a partir de lo indicado: «8-10» → 8, «20 kg» → 20. */
export function defaultsFrom(reps: string | null, load: string | null) {
  const r = reps?.match(/\d+/)?.[0];
  const isTime = reps ? /\b(s|seg|min)\b|"|''/i.test(reps) : false;
  const l = load && /kg/i.test(load) ? load.replace(",", ".").match(/\d+(\.\d+)?/)?.[0] : undefined;
  return { reps: r && !isTime ? Number(r) : null, load: l ? Number(l) : null };
}

/** Volumen de una sesión en kg (reps × carga). */
export function volume(logs: { reps: number | null; load_kg: number | null }[]) {
  return logs.reduce((s, l) => s + (l.reps ?? 0) * (l.load_kg ?? 0), 0);
}
