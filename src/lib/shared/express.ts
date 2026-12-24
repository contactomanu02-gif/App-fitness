/**
 * Rutinas Express: rutinas cortas y opcionales que el alumno hace cuando quiere.
 * No pasan por el calendario: nunca quedan pendientes ni bajan el cumplimiento.
 * Las claves son las mismas que valida la base (workouts.express).
 */
export const EXPRESS_TYPES = [
  { v: "activacion_sin", label: "Activación sin elementos", short: "Activación sin elementos", tip: null },
  { v: "activacion_con", label: "Activación con elementos", short: "Activación con elementos", tip: "Con banda, minibanda o pelota livianas: es para despertar el cuerpo, no para cansarte." },
  { v: "movilidad", label: "Movilidad", short: "Movilidad", tip: null },
  { v: "stretching", label: "Stretching", short: "Stretching", tip: "Mejor después de entrenar o a la noche. Justo antes de competir elegí «Antes de jugar»." },
  { v: "previa", label: "Antes de jugar", short: "Antes de jugar", tip: "Terminala unos 10 minutos antes de salir a jugar." },
  { v: "zona_media", label: "Zona media corta", short: "Zona media", tip: null },
] as const;
export type ExpressType = (typeof EXPRESS_TYPES)[number]["v"];

export const isExpressType = (v: unknown): v is ExpressType => EXPRESS_TYPES.some((t) => t.v === v);
export const expressType = (v: string | null | undefined) => EXPRESS_TYPES.find((t) => t.v === v);

/** Agrupa las rutinas por tipo, en el orden de EXPRESS_TYPES y sin los tipos vacíos. */
export function byExpressType<T extends { express: string | null }>(rows: T[]) {
  return EXPRESS_TYPES.map((t) => ({ ...t, items: rows.filter((r) => r.express === t.v) })).filter((g) => g.items.length);
}
