/**
 * Desafíos mensuales: se usaron hasta noviembre de 2026 y los reemplazaron las Rutinas Express.
 * Lo que marcaron los alumnos sigue en la base; esto queda solo para leer esos meses (puntaje e informes).
 */
export type ChallengeStep = { text: string; times: number };

/** Desde este mes los desafíos no se muestran ni cuentan en el puntaje. */
export const CHALLENGES_END = "2026-12-01";

export const totalTimes = (steps: ChallengeStep[]) => steps.reduce((a, s) => a + Math.max(1, s.times), 0);

/** Cuántas veces lo hizo sobre el total y si lo terminó. */
export function challengeProgress(steps: ChallengeStep[], done: number) {
  const total = totalTimes(steps);
  const n = Math.min(done, total);
  return { total, done: n, finished: done >= total, pct: total ? Math.round((n / total) * 100) : 0 };
}
