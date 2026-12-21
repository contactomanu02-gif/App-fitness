import { addDays, daysBetween, isoDow, monthLabel } from "@/lib/dates";
import { refOf } from "@/lib/intensity";
import { monthEnd, type Report } from "@/lib/report";
import { LIFTS, estimated1RM, fmtKg } from "@/lib/shared/progress";

/**
 * Datos de la imagen mensual que el entrenador le manda al alumno por WhatsApp.
 * Muestra solo lo que hizo: nada en rojo, sin faltas, sin molestias (eso queda en el informe del entrenador).
 */

/** Kilos anotados en un ejercicio un día (al cerrar la sesión, en un test o en el control del mes). */
export type KgEntry = { date: string; name: string; kg: number; reps: number | null; feel?: string | null };
export type CardLift = { name: string; from: number | null; to: number; reps: number; perHand: boolean };
type Comp = { title: string; start_date: string; end_date: string; location: string | null };
export type CardComp = { title: string; dates: string; location: string | null };
export type CardDay = { day: number; col: number; row: number; state: "done" | "partial" | null; comp: boolean };

export type MonthCard = {
  name: string;
  firstName: string;
  month: string;
  label: string;
  inProgress: boolean;
  until: string;
  done: number;
  /** Programadas hasta hoy; null si registró poco (sería mostrarle faltas que quizás no fueron). */
  total: number | null;
  hours: number;
  fullWeeks: number;
  days: CardDay[];
  rows: number;
  lifts: CardLift[];
  comps: CardComp[];
};

/** Con menos de esto registrado, la imagen dice cuántas hizo y no «de cuántas». */
export const MIN_PCT_FOR_TOTAL = 60;
/** Un salto de la mitad o más en semanas no es fuerza: es que al principio probó el peso o lo anotó mal. */
const MAX_JUMP = 1.5;
/** Cuánto para atrás puede estar el punto de partida del mes. */
export const LIFT_LOOKBACK_DAYS = 60;

const dayMonth = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
/** «8/1 al 10/1» o «5/1». */
const compDates = (c: { start_date: string; end_date: string }) =>
  c.end_date !== c.start_date ? `${dayMonth(c.start_date)} al ${dayMonth(c.end_date)}` : dayMonth(c.start_date);

const LIFT_NAMES: Record<string, string> = { sentadilla: "Sentadilla con barra", press_banca: "Press plano con barra", jalon_pecho: "Polea al pecho" };

/** Los pesos del mes de los tres básicos, con el nombre del ejercicio de la biblioteca. */
export function liftRecordEntries(rows: { month: string; lift: string; weight_kg: number; reps: number }[]): KgEntry[] {
  return rows.map((r) => ({ date: r.month, name: LIFT_NAMES[r.lift] ?? LIFTS.find((l) => l.v === r.lift)?.label ?? r.lift, kg: Number(r.weight_kg), reps: r.reps }));
}

/**
 * Hasta 4 ejercicios para mostrar: primero los que mejoraron (de cuánto a cuánto) y después
 * las mejores marcas del mes en los básicos.
 * Mejorar = más kilos Y mayor máximo estimado (subir kilos bajando mucho las repeticiones no alcanza).
 */
export function cardLifts(entries: KgEntry[], month: string, max = 4): CardLift[] {
  const first = `${month}-01`;
  const last = monthEnd(month);
  const from = addDays(first, -LIFT_LOOKBACK_DAYS);
  const by = new Map<string, (KgEntry & { reps: number })[]>();
  for (const e of entries) {
    if (!e.reps || !(e.kg > 0) || e.date < from || e.date > last) continue;
    by.set(e.name, [...(by.get(e.name) ?? []), { ...e, reps: e.reps }]);
  }
  const rm = (e: { kg: number; reps: number }) => estimated1RM(e.kg, e.reps);
  const list = [...by.entries()].flatMap(([name, all]) => {
    const rows = all.sort((a, b) => a.date.localeCompare(b.date));
    const inMonth = rows.filter((r) => r.date >= first);
    if (!inMonth.length) return [];
    const best = inMonth.reduce((a, b) => (rm(b) > rm(a) ? b : a));
    const base = rows.filter((r) => r.date < first).pop() ?? inMonth[0];
    const improved = base.date < best.date && base.feel !== "liviano" && best.kg > base.kg && rm(best) > rm(base) && best.kg < base.kg * MAX_JUMP;
    const ref = refOf(name);
    const basic = ref ? (ref.main ? 2 : 1) : 0;
    return [{ name, from: improved ? base.kg : null, to: best.kg, reps: best.reps, perHand: Boolean(ref?.perHand), basic, gain: improved ? rm(best) / rm(base) : 0 }];
  });
  return list
    .filter((l) => l.from !== null || l.basic)
    .sort((a, b) => Number(b.from !== null) - Number(a.from !== null) || b.basic - a.basic || b.gain - a.gain || b.to - a.to)
    .slice(0, max)
    .map(({ name, from, to, reps, perHand }) => ({ name, from, to, reps, perHand }));
}

export function buildMonthCard(input: {
  report: Report;
  name: string;
  firstName: string;
  today: string;
  entries: KgEntry[];
  competitions: Comp[];
}): MonthCard {
  const { report: r, today } = input;
  const first = `${r.month}-01`;
  const last = monthEnd(r.month);
  const state = new Map<string, "done" | "partial">();
  for (const s of r.sessions) {
    if (s.status === "done" || (s.status === "partial" && !state.has(s.date))) state.set(s.date, s.status);
  }
  const lead = isoDow(first) - 1;
  const count = daysBetween(first, last) + 1;
  const days = Array.from({ length: count }, (_, i): CardDay => {
    const d = addDays(first, i);
    return {
      day: i + 1,
      col: (lead + i) % 7,
      row: Math.floor((lead + i) / 7),
      state: state.get(d) ?? null,
      comp: input.competitions.some((c) => d >= c.start_date && d <= c.end_date),
    };
  });
  return {
    name: input.name,
    firstName: input.firstName,
    month: r.month,
    label: monthLabel(r.month),
    inProgress: r.inProgress,
    until: dayMonth(today),
    done: r.stats.done + r.stats.partial,
    total: r.stats.pct !== null && r.stats.pct >= MIN_PCT_FOR_TOTAL ? r.stats.total : null,
    hours: Math.round(r.stats.minutes / 60),
    fullWeeks: r.weeks.filter((w) => w.pct === 100 && w.end < today).length,
    days,
    rows: Math.ceil((lead + count) / 7),
    lifts: cardLifts(input.entries, r.month),
    comps: input.competitions.filter((c) => c.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date)).slice(0, 3).map((c) => ({ title: c.title, dates: compDates(c), location: c.location })),
  };
}

/** Mensaje de arranque para que el entrenador lo mande así o lo cambie. */
export function suggestedNote(c: MonthCard) {
  const month = c.label.split(" ")[0].toLowerCase();
  const parts: string[] = [];
  if (!c.done) parts.push(`${c.firstName}, este mes no quedaron entrenamientos marcados en la app. Marcá cada uno al terminar, así te ajusto los kilos y vemos cómo avanzás.`);
  else if (c.inProgress) parts.push(`${c.firstName}, llevás ${c.done} ${c.done === 1 ? "entrenamiento" : "entrenamientos"} en ${month}.`);
  else parts.push(`${c.firstName}, cerraste ${month} con ${c.done} ${c.done === 1 ? "entrenamiento" : "entrenamientos"}.`);
  const up = c.lifts.find((l) => l.from !== null);
  if (up) parts.push(`En ${up.name.toLowerCase()} pasaste de ${fmtKg(up.from!)} a ${fmtKg(up.to)} kg.`);
  if (c.comps[0]) parts.push(`Lo que viene: ${c.comps[0].title}, ${c.comps[0].dates}.`);
  else if (c.done) parts.push("¡Seguimos sumando!");
  return parts.join(" ");
}
