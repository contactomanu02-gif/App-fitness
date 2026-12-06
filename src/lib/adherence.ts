import { addDays, mondayOf } from "@/lib/dates";
import { countable } from "@/lib/streak";

type Row = { date: string; status: string };
const isDone = (s: string) => s === "done" || s === "partial";

/**
 * Cumplimiento entre dos fechas (inclusive), contando solo sesiones hasta hoy.
 * `torneos` = lunes de las semanas de torneo: ahí registrar es opcional y lo no hecho no cuenta.
 */
export function adherence(rows: Row[], from: string, to: string, today: string, torneos?: Set<string>) {
  const end = to < today ? to : today;
  const due = countable(rows.filter((r) => r.date >= from && r.date <= end), torneos);
  const done = due.filter((r) => isDone(r.status)).length;
  return { due: due.length, done, pct: due.length ? Math.round((done / due.length) * 100) : null };
}

/** Cumplimiento por semana (lunes a domingo), de la más vieja a la actual. */
export function weeklyCompliance(rows: Row[], today: string, weeks = 8, torneos?: Set<string>) {
  const thisMonday = mondayOf(today);
  return Array.from({ length: weeks }, (_, i) => {
    const start = addDays(thisMonday, -7 * (weeks - 1 - i));
    return { start, torneo: !!torneos?.has(start), ...adherence(rows, start, addDays(start, 6), today, torneos) };
  });
}

/** Alumnos con baja adherencia: menos del umbral con al menos `minDue` sesiones vencidas. */
export function lowAdherence<T extends { athlete_id: string }>(
  rows: (Row & T)[],
  from: string,
  today: string,
  threshold = 60,
  minDue = 2,
  torneosBy?: Map<string, Set<string>>,
) {
  const by = new Map<string, Row[]>();
  for (const r of rows) by.set(r.athlete_id, [...(by.get(r.athlete_id) ?? []), r]);
  return [...by.entries()]
    .map(([athleteId, list]) => ({ athleteId, ...adherence(list, from, today, today, torneosBy?.get(athleteId)) }))
    .filter((a) => a.due >= minDue && (a.pct ?? 100) < threshold)
    .sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0));
}

/** Semanas de torneo de cada alumno (lunes), a partir de sus torneos. */
export function tournamentWeeksBy(events: { athlete_id: string; start_date: string; end_date: string }[]) {
  const out = new Map<string, Set<string>>();
  for (const e of events) {
    let set = out.get(e.athlete_id);
    if (!set) out.set(e.athlete_id, (set = new Set()));
    for (let m = mondayOf(e.start_date); m <= e.end_date; m = addDays(m, 7)) set.add(m);
  }
  return out;
}
