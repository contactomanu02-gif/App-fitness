/**
 * Carga semanal de un alumno: cuánto trabajo tiene planificado cada semana y cuánto hizo.
 *
 * Carga de una sesión = series totales × % de intensidad / 100 (el "tonelaje relativo":
 * volumen por intensidad, sin necesitar los kilos). Así se ve la periodización: semanas
 * de carga, descarga antes de un torneo importante (menos series y menos %), semana de
 * torneo (la mitad de series) y recuperación después.
 * - Sesión sin % cargado: cuenta al 60 % (activaciones, movilidad).
 * - Hecha = toda la carga; modificada (parte) = la mitad; no hecha = 0.
 * Además junta el esfuerzo sentido (esfuerzo 1-10 × minutos, método de Foster) de lo que cerró.
 */
import { addDays, mondayOf } from "@/lib/dates";
import { importanceOf } from "@/lib/peaking";

export const DEFAULT_PCT = 60;

export type LoadSession = {
  date: string;
  status: string;
  pct: number | null;
  sets: number;
  rpe: number | null;
  minutes: number | null;
  plannedMinutes: number | null;
};
export type LoadComp = { id: string; title: string; start_date: string; end_date: string; importance: number | null };

export type LoadWeek = {
  start: string;
  /** Semana actual o pasada: tiene "hecha". */
  past: boolean;
  current: boolean;
  sessions: number;
  sets: number;
  /** % promedio ponderado por series. */
  pct: number | null;
  planned: number;
  done: number | null;
  /** Esfuerzo × minutos de lo que cerró (null si no cerró nada con esfuerzo). */
  felt: number | null;
  comps: LoadComp[];
  /** Sube más de 30 % sobre el promedio de las 4 semanas anteriores y supera la más alta de ellas. */
  spike: boolean;
};

export type LoadWarning = { kind: "sin-descarga" | "subida"; week: string; text: string };

const round = (n: number) => Math.round(n);

export function sessionLoad(s: Pick<LoadSession, "sets" | "pct">) {
  return (s.sets * (s.pct ?? DEFAULT_PCT)) / 100;
}

const doneShare = (status: string) => (status === "done" ? 1 : status === "partial" ? 0.5 : 0);

/** Semanas de lunes a domingo desde `back` semanas atrás hasta `ahead` semanas adelante (incluye la actual). */
export function weeklyLoad(today: string, sessions: LoadSession[], comps: LoadComp[], back = 6, ahead = 10): LoadWeek[] {
  const first = addDays(mondayOf(today), -7 * back);
  const thisWeek = mondayOf(today);
  const out: LoadWeek[] = [];
  for (let i = 0; i < back + 1 + ahead; i++) {
    const start = addDays(first, i * 7);
    const end = addDays(start, 6);
    const here = sessions.filter((s) => s.date >= start && s.date <= end);
    const past = start <= thisWeek;
    let planned = 0;
    let done = 0;
    let sets = 0;
    let pctSets = 0;
    let felt = 0;
    let feltN = 0;
    for (const s of here) {
      const l = sessionLoad(s);
      planned += l;
      done += l * doneShare(s.status);
      sets += s.sets;
      pctSets += s.sets * (s.pct ?? DEFAULT_PCT);
      if ((s.status === "done" || s.status === "partial") && s.rpe !== null) {
        felt += s.rpe * (s.minutes ?? s.plannedMinutes ?? 60);
        feltN++;
      }
    }
    out.push({
      start,
      past,
      current: start === thisWeek,
      sessions: here.length,
      sets,
      pct: sets ? round(pctSets / sets) : null,
      planned: round(planned),
      done: past ? round(done) : null,
      felt: feltN ? round(felt) : null,
      comps: comps.filter((c) => c.start_date <= end && c.end_date >= start),
      spike: false,
    });
  }
  // Subidas fuertes: lo que cuenta es lo hecho en semanas cerradas y lo planificado de acá en adelante.
  const value = (w: LoadWeek) => (w.past && !w.current ? (w.done ?? 0) : w.planned);
  out.forEach((w, i) => {
    const prev = out.slice(Math.max(0, i - 4), i).map(value).filter((v) => v > 0);
    if (prev.length < 3 || value(w) === 0) return;
    const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
    // Volver a la carga de hace unas semanas (después de una descarga) no es un salto: tiene que superar lo más alto del mes.
    w.spike = value(w) > avg * 1.3 && value(w) > Math.max(...prev) * 1.1 && value(w) - avg >= 5;
  });
  return out;
}

/**
 * Avisos para el entrenador:
 * - Torneo de 4 o 5 estrellas que viene y la semana anterior no baja la carga (al menos 15 % menos
 *   que el promedio de las 3 semanas previas): falta la descarga.
 * - Semanas que vienen con una subida fuerte de carga (más de 30 % sobre el promedio de las 4 anteriores
 *   y más de 10 % sobre la más alta: volver a cargar después de una descarga no cuenta).
 */
export function loadWarnings(today: string, weeks: LoadWeek[]): LoadWarning[] {
  const out: LoadWarning[] = [];
  const thisWeek = mondayOf(today);
  const seen = new Set<string>();
  weeks.forEach((w, i) => {
    for (const c of w.comps) {
      if (seen.has(c.id) || importanceOf(c) < 4 || c.start_date < today || mondayOf(c.start_date) !== w.start) continue;
      seen.add(c.id);
      const pre = weeks[i - 1];
      const base = weeks.slice(Math.max(0, i - 4), i - 1).map((x) => x.planned).filter((v) => v > 0);
      if (!pre || pre.start < thisWeek || base.length < 2 || pre.planned === 0) continue;
      const avg = base.reduce((a, b) => a + b, 0) / base.length;
      if (pre.planned > avg * 0.85)
        out.push({
          kind: "sin-descarga",
          week: pre.start,
          text: `La semana antes de ${c.title} no baja la carga (${pre.planned} contra ${round(avg)} de las semanas anteriores). Conviene una descarga para que llegue fresco.`,
        });
    }
    if (w.spike && w.start >= thisWeek)
      out.push({ kind: "subida", week: w.start, text: `La semana del ${dayMonth(w.start)} sube fuerte la carga (${w.planned}). Revisá que no sea un salto brusco.` });
  });
  return out;
}

function dayMonth(s: string) {
  const [, m, d] = s.split("-").map(Number);
  return `${d}/${m}`;
}
