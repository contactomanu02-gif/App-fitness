/**
 * Duración real estimada de una sesión, contando los descansos (pedido de Manu, 30/11:
 * «16 ejercicios no entran nunca en 60 minutos»). La app no pide pausas, pero el tiempo real
 * las tiene: entre vueltas de un bloque, cargar la barra, cambiar de máquina, tomar agua.
 *
 * Modelo (el mismo que usa el generador de rutinas, rutinas/ajuste.py):
 * - Cada serie: repeticiones × 3,5 s con carga (3 s potencia, 2 s zona media, movilidad y calor),
 *   o el tiempo/distancia que diga («30 s», «20 m», «2 min»). «c/lado» o «por pierna» cuenta doble.
 * - Cambio de ejercicio dentro de la vuelta: 60 s con carga, 20 s sin carga.
 * - Si el bloque tiene un básico, cada vuelta dura por lo menos su serie + el descanso que pide el %
 *   (90 s bajo 70 %, 2 min hasta 79 %, 3 min hasta 84 %, 4 min desde 85 %).
 * - Cada bloque suma 2 min para armarse (30 s la zona media y la entrada en calor) y los básicos,
 *   series de aproximación (2 min; 3 min desde 80 %; 4 min desde 85 %).
 *
 * Con eso, en 60 min de hipertrofia entran la zona media (3 vueltas), la entrada en calor (1 vuelta)
 * y 9 ejercicios de fuerza en 3 bloques de 3 (pedido de Manu 30/11: «mínimo 9 de fuerza en
 * hipertrofia, no se puede ir la mitad en movilidad»). En fuerza máxima, un bloque de 4 con los
 * básicos y descansos largos, y otro de 3 si entra. Ver rutinas/reforzar.py.
 */

export const BASICS = new Set([
  "sentadilla con barra",
  "press plano con barra",
  "polea al pecho",
  "peso muerto con barra",
  "press inclinado con barra",
  "dominadas",
]);

const LIGHT = new Set(["core", "movilidad", "activacion"]);
const WARM = new Set(["sentadilla sin peso", "estocada frontal", "estocada lateral", "flexiones inclinadas"]);

export type DurationItem = { name: string; category: string | null; sets: number | null; reps: string | null };
export type DurationBlock = { items: DurationItem[]; warm?: boolean };

/** Segundos de trabajo de una serie y si es por tiempo. */
export function workOf(reps: string | null): { n: number; timed: boolean } {
  const r = (reps ?? "").toLowerCase();
  const m = r.match(/(\d+)/);
  const n = m ? Number(m[1]) : 10;
  const two = /c\/|por lado|por pierna|por brazo/.test(r) ? 2 : 1;
  if (/\d+\s*min/.test(r)) return { n: n * 60 * two, timed: true };
  if (/\d+\s*(s|seg)\b/.test(r)) return { n: n * two, timed: true };
  if (/\d+\s*m\b/.test(r)) return { n: n * 1.2 * two, timed: true };
  return { n: n * two, timed: false };
}

export function restFor(pct: number | null) {
  const p = pct ?? 0;
  return p < 70 ? 90 : p < 80 ? 120 : p < 85 ? 180 : 240;
}

const isBasic = (name: string) => BASICS.has(name.trim().toLowerCase());

/** Minutos reales estimados de una sesión. */
export function estimateMinutes(blocks: DurationBlock[], pct: number | null): number {
  let total = 0;
  for (const b of blocks) {
    let round = 0;
    let basicWork = 0;
    for (const it of b.items) {
      const light = b.warm || LIGHT.has(it.category ?? "");
      const tempo = light ? 2 : it.category === "potencia" ? 3 : 3.5;
      const { n, timed } = workOf(it.reps);
      const work = timed ? n : n * tempo;
      round += work + (light ? 20 : 60);
      if (isBasic(it.name)) basicWork = Math.max(basicWork, work);
    }
    if (basicWork) round = Math.max(round, basicWork + restFor(pct));
    const rounds = Math.max(1, ...b.items.map((i) => i.sets ?? 1));
    const p = pct ?? 0;
    total += rounds * round + (b.warm ? 30 : 120) + (basicWork ? (p >= 85 ? 240 : p >= 80 ? 180 : 120) : 0);
  }
  return Math.round(total / 60);
}

/**
 * Arma los bloques desde la lista de ejercicios de una sesión (ejercicios seguidos con el mismo
 * grupo forman un bloque). Los dos primeros bloques sin básicos y con ejercicios sin carga son la
 * zona media y la entrada en calor (reglas de Manu).
 */
export function blocksFrom(items: (DurationItem & { group: string | null })[]): DurationBlock[] {
  const out: (DurationBlock & { group: string | null })[] = [];
  for (const it of items) {
    const last = out.at(-1);
    if (last && it.group !== null && last.group === it.group) last.items.push(it);
    else out.push({ group: it.group, items: [it] });
  }
  // Sin peso: zona media, movilidad o el calor general (sentadillas y estocadas sin peso, flexiones
  // inclinadas). Desde el 30/11 el calor puede ir dentro de la zona media, así que el segundo bloque
  // puede ser ya de fuerza (máquinas, sin básicos): solo es calor si tiene algo de esto.
  return out.map((b, k) => ({
    items: b.items,
    warm: k < 2 && !b.items.some((i) => isBasic(i.name)) && b.items.some((i) => LIGHT.has(i.category ?? "") || WARM.has(i.name.trim().toLowerCase())),
  }));
}

/** Aviso para el entrenador si la sesión no entra en sus minutos (margen de 5 min). */
export function durationWarning(estimated: number, planned: number | null) {
  const target = planned ?? 60;
  if (estimated <= target + 5) return null;
  return `En la práctica lleva unos ${estimated} min (con los descansos) y está pensada para ${target}. Sacá un bloque o alguna vuelta.`;
}
