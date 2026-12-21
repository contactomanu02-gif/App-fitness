import { addDays, daysBetween, isoDow, monthLabel } from "@/lib/dates";
import { refOf } from "@/lib/intensity";
import { monthEnd, statusKey, type Report } from "@/lib/report";
import { LIFTS, estimated1RM, fmtKg } from "@/lib/shared/progress";

/**
 * Datos de la imagen mensual que el entrenador le manda al alumno por WhatsApp.
 * Pedido de Manu (2026-12-21): felicita lo logrado y marca qué falta mejorar, como un pedido concreto.
 * Las molestias no van en la imagen: quedan en el informe del entrenador.
 */

/** Kilos anotados en un ejercicio un día (al cerrar la sesión, en un test o en el control del mes). */
export type KgEntry = { date: string; name: string; kg: number; reps: number | null; feel?: string | null; /** Anotado al cerrar una sesión. */ session?: boolean };
export type CardLift = { name: string; from: number | null; to: number; reps: number; perHand: boolean };
type Comp = { title: string; start_date: string; end_date: string; location: string | null };
export type CardComp = { title: string; dates: string; location: string | null };
export type CardDay = { day: number; col: number; row: number; state: "done" | "partial" | "missed" | null; comp: boolean };

export type MonthCard = {
  name: string;
  firstName: string;
  month: string;
  label: string;
  inProgress: boolean;
  until: string;
  done: number;
  /** Programadas hasta hoy (sin las opcionales de semanas de torneo). */
  total: number;
  hours: number;
  fullWeeks: number;
  days: CardDay[];
  rows: number;
  lifts: CardLift[];
  comps: CardComp[];
  /** Textos sugeridos: el entrenador los puede cambiar antes de mandar la imagen. */
  wins: string[];
  asks: string[];
  note: string;
};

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
 * Hasta 3 ejercicios para mostrar: primero los que mejoraron (de cuánto a cuánto) y después
 * las mejores marcas del mes en los básicos.
 * Mejorar = más kilos Y mayor máximo estimado (subir kilos bajando mucho las repeticiones no alcanza).
 */
export function cardLifts(entries: KgEntry[], month: string, max = 3): CardLift[] {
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
  /** Tiene una lesión sin resolver: no se le pide subir kilos. */
  injured?: boolean;
}): MonthCard {
  const { report: r, today } = input;
  const first = `${r.month}-01`;
  const last = monthEnd(r.month);
  // Si un día tuvo más de una sesión, manda la mejor. Lo no hecho en semana de torneo es opcional: no se marca.
  const rank = { missed: 0, partial: 1, done: 2 };
  const state = new Map<string, keyof typeof rank>();
  for (const s of r.sessions) {
    const k = statusKey(s, today);
    const v = k === "done" || k === "partial" ? k : k === "missed" || k === "skipped" ? "missed" : null;
    const had = state.get(s.date);
    if (v && (!had || rank[v] > rank[had])) state.set(s.date, v);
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
  const lifts = cardLifts(input.entries, r.month);
  const fullWeeks = r.weeks.filter((w) => w.pct === 100 && w.end < today).length;
  const comps = input.competitions.filter((c) => c.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date));
  return {
    name: input.name,
    firstName: input.firstName,
    month: r.month,
    label: monthLabel(r.month),
    inProgress: r.inProgress,
    until: dayMonth(today),
    done: r.stats.done + r.stats.partial,
    total: r.stats.total,
    hours: Math.round(r.stats.minutes / 60),
    fullWeeks,
    days,
    rows: Math.ceil((lead + count) / 7),
    lifts,
    comps: comps.slice(0, 2).map((c) => ({ title: c.title, dates: compDates(c), location: c.location })),
    wins: wins(r, lifts, fullWeeks),
    asks: asks(input, comps[0]),
    note: closing(input.firstName, r),
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const doneOf = (r: Report) => r.stats.done + r.stats.partial;

/** Lo que logró, para felicitar (hasta 3). */
function wins(r: Report, lifts: CardLift[], fullWeeks: number) {
  const out: string[] = [];
  const done = doneOf(r);
  if (r.stats.pct !== null && r.stats.pct >= 80 && r.stats.total >= 3) out.push(`Cumpliste el ${r.stats.pct} % de lo planificado.`);
  else if (done) out.push(`Sumaste ${plural(done, "entrenamiento", "entrenamientos")}.`);
  if (fullWeeks) out.push(`${plural(fullWeeks, "semana completa", "semanas completas")}, sin saltear nada.`);
  const up = lifts.filter((l) => l.from !== null);
  if (up[0]) out.push(`Subiste de ${fmtKg(up[0].from!)} a ${fmtKg(up[0].to)} kg en ${up[0].name.toLowerCase()}.`);
  if (r.share.finished) out.push(r.share.finished === 1 ? "Completaste un desafío del mes." : `Completaste ${r.share.finished} desafíos del mes.`);
  return out.slice(0, 3);
}

/** Con un torneo así de cerca se baja la carga: no se piden más kilos. */
const DELOAD_DAYS = 14;

/** Lo que hay que pedirle (hasta 3), de lo más importante a lo menos. */
function asks(input: { report: Report; today: string; entries: KgEntry[]; injured?: boolean }, next: Comp | undefined) {
  const r = input.report;
  const out: string[] = [];
  const done = doneOf(r);
  if (r.stats.skipped) out.push(`No saltear sesiones: ${r.stats.skipped === 1 ? "faltó 1" : `faltaron ${r.stats.skipped}`}. Si una semana no llegás, avisame y la acomodamos.`);
  if (r.stats.missed) out.push(`Marcar cada sesión al terminar: ${r.stats.missed === 1 ? "quedó 1" : `quedaron ${r.stats.missed}`} sin registrar.`);
  const first = `${r.month}-01`;
  const inMonth = input.entries.filter((e) => e.date >= first && e.date <= monthEnd(r.month));
  const withKg = new Set(inMonth.filter((e) => e.session).map((e) => e.date)).size;
  if (done >= 2 && withKg < done / 2) out.push(withKg ? `Anotar los kilos: están en ${withKg} de ${done} entrenamientos.` : "Anotar los kilos de cada ejercicio, así te ajusto las cargas.");
  const near = next && daysBetween(input.today, next.start_date) <= DELOAD_DAYS;
  const goal = input.injured || r.pains.length || near ? null : strengthGoal(input.entries, r.month);
  if (goal) out.push(`Superar los ${fmtKg(goal.kg)} kg en ${goal.name.toLowerCase()}.`);
  return out.slice(0, 3);
}

/**
 * Un básico que repitió en el mes y no mejoró: la marca a superar es su mejor peso reciente.
 * Si lo último que levantó está muy por debajo de esa marca, no se usa: suele ser un peso mal anotado o de prueba.
 */
const MAX_DROP = 0.85;
function strengthGoal(entries: KgEntry[], month: string) {
  const first = `${month}-01`;
  const improved = new Set(cardLifts(entries, month, Infinity).filter((l) => l.from !== null).map((l) => l.name));
  const by = new Map<string, KgEntry[]>();
  for (const e of entries) {
    if (e.kg > 0 && e.reps && refOf(e.name) && !improved.has(e.name) && e.date >= addDays(first, -LIFT_LOOKBACK_DAYS) && e.date <= monthEnd(month)) by.set(e.name, [...(by.get(e.name) ?? []), e]);
  }
  return [...by.entries()]
    .filter(([, rows]) => new Set(rows.map((x) => x.date)).size > 1 && rows.some((x) => x.date >= first))
    .filter(([, rows]) => rows.reduce((a, b) => (b.date > a.date ? b : a)).kg >= Math.max(...rows.map((x) => x.kg)) * MAX_DROP)
    .map(([name, rows]) => ({ name, kg: Math.max(...rows.map((x) => x.kg)), main: Number(Boolean(refOf(name)?.main)), ratio: refOf(name)!.ratio }))
    .sort((a, b) => b.main - a.main || b.ratio - a.ratio || a.name.localeCompare(b.name, "es"))[0];
}

/** Cierre corto. No repite números: ya están en lo logrado y lo pedido. */
function closing(firstName: string, r: Report) {
  const pct = r.stats.pct ?? 0;
  if (!doneOf(r)) return `${firstName}, retomemos esta semana. Escribime y vemos cómo acomodarlo.`;
  if (pct >= 80) return `¡Muy buen mes, ${firstName}! Sigamos así.`;
  if (pct >= 50) return `Buen trabajo, ${firstName}. Con un poco más de constancia vas a ver el salto.`;
  return `${firstName}, lo que hiciste suma. El mes que viene vamos por más constancia.`;
}
