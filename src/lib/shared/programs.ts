// Parte de "programs" que se puede usar en el navegador: sin zod, para que la app pese menos en el celular.
// Las validaciones de formularios (zod) quedan en src/lib/programs.ts, que además re-exporta todo esto.

export const WEEKDAYS = [
  { v: 1, short: "Lun", label: "Lunes" },
  { v: 2, short: "Mar", label: "Martes" },
  { v: 3, short: "Mié", label: "Miércoles" },
  { v: 4, short: "Jue", label: "Jueves" },
  { v: 5, short: "Vie", label: "Viernes" },
  { v: 6, short: "Sáb", label: "Sábado" },
  { v: 7, short: "Dom", label: "Domingo" },
] as const;

export const PROGRAM_STATUS = [
  { v: "draft", label: "Borrador" },
  { v: "active", label: "Activa" },
  { v: "archived", label: "Archivada" },
] as const;

/**
 * Asigna letras de grupo (A, B, C…) a partir de qué ejercicios van unidos al anterior.
 * Es el código que se guarda en la base; en pantalla se muestra como bloque 1, 2, 3 (ver displayLabels).
 */
export function groupLabels(linked: boolean[]): (string | null)[] {
  let g = -1;
  return linked.map((l, i) => {
    if (i === 0 || !l) g++;
    return g < 26 ? String.fromCharCode(65 + g) : null;
  });
}

/**
 * Número de bloque de cada ejercicio (1, 2, 3…), en orden de aparición. Ejercicios seguidos con la
 * misma letra guardada forman un bloque; uno suelto (o sin letra) es un bloque propio.
 * Las letras quedan solo como código interno: el entrenador y el alumno siempre ven números.
 */
export function blockNumbers(labels: (string | null)[]): number[] {
  let n = 0;
  return labels.map((l, i) => (i === 0 || !l || l !== labels[i - 1] ? ++n : n));
}

/** Etiqueta visible de cada ejercicio: 1.1, 1.2, 2, 3.1… (solo numera adentro si el bloque tiene más de uno). */
export function displayLabels(labels: (string | null)[]): string[] {
  const nums = blockNumbers(labels);
  const size = new Map<number, number>();
  nums.forEach((b) => size.set(b, (size.get(b) ?? 0) + 1));
  const seen = new Map<number, number>();
  return nums.map((b) => {
    const k = (seen.get(b) ?? 0) + 1;
    seen.set(b, k);
    return (size.get(b) ?? 0) > 1 ? `${b}.${k}` : String(b);
  });
}

/**
 * Texto que explica al alumno cómo hacer un grupo de ejercicios (1.1, 1.2, 1.3…).
 * Devuelve el texto solo en el primer ejercicio de un grupo de 2 o más; si no, null.
 */
export function groupIntro(labels: (string | null)[], i: number): string | null {
  const l = labels[i];
  if (!l || (i > 0 && labels[i - 1] === l)) return null;
  const n = labels.filter((x) => x === l).length;
  if (n < 2) return null;
  return `Bloque ${blockNumbers(labels)[i]} · Hacé una serie de cada uno (${n} ejercicios) y volvé a empezar hasta completar las series.`;
}

/** Ejercicios en los que tiene sentido anotar el peso. */
export function tracksLoad(category: string | null | undefined, load: string | null | undefined) {
  return category === "fuerza" || Boolean(load);
}

/** Resumen corto de la prescripción: «3 × 8-10 · 20 kg». Pausas y RPE ya no se muestran (pedido de Manu). */
export function prescription(i: { sets?: number | null; reps?: string | null; load?: string | null; rest_sec?: number | null; rpe?: number | null }) {
  const parts: string[] = [];
  if (i.sets && i.reps) parts.push(`${i.sets} × ${i.reps}`);
  else if (i.sets) parts.push(`${i.sets} series`);
  else if (i.reps) parts.push(i.reps);
  if (i.load) parts.push(i.load);
  return parts.join(" · ");
}

// ---------------------------------------------------------------- días del alumno

/** Mayor cantidad de días distintos con sesiones en una misma semana de la planificación. */
export function maxDaysPerWeek(ws: { block_id: string | null; week_index: number | null; day_index: number | null }[]): number {
  const weeks = new Map<string, Set<number>>();
  for (const w of ws) {
    if (!w.block_id || w.week_index == null || w.day_index == null) continue;
    const key = `${w.block_id}:${w.week_index}`;
    if (!weeks.has(key)) weeks.set(key, new Set());
    weeks.get(key)!.add(w.day_index);
  }
  return Math.max(0, ...[...weeks.values()].map((s) => s.size));
}

const joinNames = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`);

/**
 * Aviso para el entrenador después de asignar una planificación acomodada a los días de cada alumno:
 * quién no tiene días cargados (queda con los días de la plantilla) y quién tiene menos días que sesiones por semana.
 */
export function fitNotes(athletes: { name: string; days: number }[], perWeek: number): string | null {
  if (perWeek <= 0) return null;
  const none = athletes.filter((a) => a.days === 0).map((a) => a.name);
  const few = athletes.filter((a) => a.days > 0 && a.days < perWeek);
  const parts: string[] = [];
  if (none.length)
    parts.push(
      `${joinNames(none)} no ${none.length === 1 ? "tiene" : "tienen"} cargados sus días de entrenamiento, así que ${none.length === 1 ? "le quedaron" : "les quedaron"} los días de la plantilla. Podés cargarlos en su ficha y volver a asignar.`,
    );
  if (few.length)
    parts.push(
      `${joinNames(few.map((a) => `${a.name} (${a.days} ${a.days === 1 ? "día" : "días"})`))} ${few.length === 1 ? "entrena" : "entrenan"} menos días que las ${perWeek} sesiones por semana: las que no entraban quedaron en el día libre más cercano.`,
    );
  return parts.length ? parts.join(" ") : null;
}
