/**
 * Torneos que se cargan DESPUÉS de asignar una planificación.
 * La planificación no se pierde: las sesiones que caen en días de torneo se mueven
 * al día libre más cercano de esa misma semana. Nunca van:
 *  - a un día de torneo,
 *  - al día antes de un torneo de 3 estrellas o más (ese día descansa; la activación es el mismo día del torneo),
 *  - al día después de un torneo de 4 o 5 estrellas (recuperación),
 *  - a un día que ya tiene otra sesión.
 * Si esa semana no tiene lugar, se avisa y el entrenador puede correr la planificación.
 * Es una propuesta: el entrenador la aprueba.
 */
import { addDays, mondayOf } from "@/lib/dates";

export type FitComp = { id: string; title: string; start_date: string; end_date: string; importance: number | null };
/** fixed = sesión del modo torneo (previa, activación, recuperación): ocupa el día pero no se mueve. */
export type FitSession = { id: string; date: string; status: string; name: string; fixed?: boolean };
/** torneo = se juega ese día; activacion = día antes de un torneo de 3 estrellas o más. */
export type ClashKind = "torneo" | "activacion";
export type Move = { id: string; name: string; from: string; to: string | null; comp: FitComp; kind: ClashKind };

const imp = (c: FitComp) => c.importance ?? 3;
const dowOf = (s: string) => ((new Date(`${s}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

function daysOf(c: FitComp): string[] {
  const out: string[] = [];
  for (let d = c.start_date; d <= c.end_date && out.length < 61; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Torneo que se juega ese día (el más importante si hay dos). */
export function compOn(date: string, comps: FitComp[]): FitComp | null {
  const here = comps.filter((c) => c.start_date <= date && c.end_date >= date);
  return here.sort((a, b) => imp(b) - imp(a))[0] ?? null;
}

/** Días donde no conviene poner una sesión de la planificación. */
export function blockedDays(comps: FitComp[]): Set<string> {
  const out = new Set<string>();
  for (const c of comps) {
    for (const d of daysOf(c)) out.add(d);
    if (imp(c) >= 3) out.add(addDays(c.start_date, -1));
    if (imp(c) >= 4) out.add(addDays(c.end_date, 1));
  }
  return out;
}

/** Sesiones pendientes (de hoy en adelante) que caen en días de torneo o el día antes de uno importante. */
export function clashes(today: string, sessions: FitSession[], comps: FitComp[]) {
  const out: { s: FitSession; comp: FitComp; kind: ClashKind }[] = [];
  for (const s of sessions) {
    if (s.status !== "planned" || s.date < today || s.fixed) continue;
    const c = compOn(s.date, comps);
    if (c) {
      out.push({ s, comp: c, kind: "torneo" });
      continue;
    }
    const next = comps.filter((x) => imp(x) >= 3 && addDays(x.start_date, -1) === s.date).sort((a, b) => imp(b) - imp(a))[0];
    if (next) out.push({ s, comp: next, kind: "activacion" });
  }
  return out.sort((a, b) => a.s.date.localeCompare(b.s.date));
}

/**
 * Propone a qué día va cada sesión que pisa un torneo.
 * trainingDays: días que entrena el alumno (lunes = 1 … domingo = 7); si tiene, se prefieren.
 */
export function proposeMoves(today: string, sessions: FitSession[], comps: FitComp[], trainingDays: number[] = []): Move[] {
  const blocked = blockedDays(comps);
  const taken = new Set(sessions.map((s) => s.date));
  const prefer = new Set(trainingDays);
  const moves: Move[] = [];
  for (const { s, comp, kind } of clashes(today, sessions, comps)) {
    const monday = mondayOf(s.date);
    let best: { d: string; score: number } | null = null;
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      if (d === s.date || d < today || blocked.has(d) || taken.has(d)) continue;
      const dist = Math.abs(i + 1 - dowOf(s.date));
      // Más cerca primero; a igual distancia, antes del torneo (después se llega cansado).
      let score = dist * 4 + (d < s.date ? 0 : 1);
      if (prefer.size && !prefer.has(i + 1)) score += 2; // mejor un día que ya entrena
      if (taken.has(addDays(d, -1)) || taken.has(addDays(d, 1))) score += 1; // evitar días seguidos
      if (!best || score < best.score) best = { d, score };
    }
    if (best) {
      taken.delete(s.date);
      taken.add(best.d);
    }
    moves.push({ id: s.id, name: s.name, from: s.date, to: best?.d ?? null, comp, kind });
  }
  return moves;
}

/** Cómo se ajustan las series según la fase de la semana. */
export type Volume = "normal" | "descarga" | "torneo";

export function setsFor(original: number, volume: Volume): number {
  if (volume === "torneo") return Math.max(1, Math.ceil(original / 2));
  if (volume === "descarga") return original >= 4 ? 3 : original >= 2 ? 2 : original;
  return original;
}

/**
 * Modo torneo: las sesiones de la planificación que caen en un día que el modo torneo
 * va a usar (previa, activación, recuperación) se pasan al día libre más cercano de esa
 * semana, así no se pierden. Si no hay lugar, to = null.
 */
export function movesForKit(today: string, sessions: FitSession[], kitDays: string[], comps: FitComp[], trainingDays: number[] = []) {
  const kit = new Set(kitDays);
  const blocked = blockedDays(comps);
  for (const d of kit) blocked.add(d);
  const taken = new Set([...sessions.map((s) => s.date), ...kit]);
  const prefer = new Set(trainingDays);
  const out: { id: string; from: string; to: string | null }[] = [];
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    if (s.status !== "planned" || s.fixed || s.date < today || !kit.has(s.date)) continue;
    const monday = mondayOf(s.date);
    let best: { d: string; score: number } | null = null;
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      if (d < today || blocked.has(d) || taken.has(d)) continue;
      let score = Math.abs(i + 1 - dowOf(s.date)) * 4 + (d < s.date ? 0 : 1);
      if (prefer.size && !prefer.has(i + 1)) score += 2;
      if (taken.has(addDays(d, -1)) || taken.has(addDays(d, 1))) score += 1;
      if (!best || score < best.score) best = { d, score };
    }
    if (best) taken.add(best.d);
    out.push({ id: s.id, from: s.date, to: best?.d ?? null });
  }
  return out;
}
