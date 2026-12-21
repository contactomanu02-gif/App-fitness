import { describe, expect, it } from "vitest";
import { buildMonthCard, cardLifts, type KgEntry } from "./month-card";
import { buildReport, type ReportSession } from "./report";

const e = (date: string, name: string, kg: number, reps: number, feel = "justo"): KgEntry => ({ date, name, kg, reps, feel });
const s = (date: string, status: string): ReportSession => ({ date, status, name: "Fuerza", duration_min: status === "done" ? 60 : null, session_rpe: null, comment: null, pain: false, pain_area: null, pain_level: null });
const card = (sessions: ReportSession[], today: string, entries: KgEntry[] = [], competitions: Parameters<typeof buildMonthCard>[0]["competitions"] = []) =>
  buildMonthCard({
    report: buildReport({ month: "2026-12", today, sessions, prevSessions: [], lifts: [], challenges: [] }),
    name: "Ana Pérez",
    firstName: "Ana",
    today,
    entries,
    competitions,
  });

describe("kilos de la imagen del mes", () => {
  it("compara contra lo último de antes del mes y pone primero lo que mejoró", () => {
    const l = cardLifts([e("2026-11-30", "Press plano con barra", 45, 10), e("2026-12-04", "Press plano con barra", 50, 10), e("2026-12-05", "Sentadilla con barra", 70, 8)], "2026-12");
    expect(l).toEqual([
      { name: "Press plano con barra", from: 45, to: 50, reps: 10, perHand: false },
      { name: "Sentadilla con barra", from: null, to: 70, reps: 8, perHand: false },
    ]);
  });

  it("no llama mejora a subir kilos bajando mucho las repeticiones, ni a un primer peso liviano o mal anotado", () => {
    const from = (rows: KgEntry[]) => cardLifts(rows, "2026-12")[0]?.from ?? null;
    expect(from([e("2026-11-30", "Sentadilla con barra", 70, 12), e("2026-12-14", "Sentadilla con barra", 75, 8)])).toBeNull();
    expect(from([e("2026-11-30", "Sentadilla con barra", 50, 10, "liviano"), e("2026-12-14", "Sentadilla con barra", 60, 10)])).toBeNull();
    expect(from([e("2026-12-01", "Sentadilla sumo", 0.5, 12), e("2026-12-14", "Sentadilla sumo", 8, 10)])).toBeNull();
  });

  it("deja afuera accesorios sin mejora y lo que no es del mes", () => {
    expect(cardLifts([e("2026-12-02", "Vuelos laterales", 8, 15), e("2026-11-10", "Hip thrust", 60, 8), e("2027-01-02", "Hip thrust", 70, 8)], "2026-12")).toEqual([]);
  });
});

describe("imagen del mes", () => {
  it("marca en el calendario lo hecho y lo pendiente, cada día en su columna", () => {
    const c = card([s("2026-12-01", "done"), s("2026-12-02", "skipped"), s("2026-12-03", "planned"), s("2026-12-28", "planned")], "2026-12-20");
    expect(c.days[0]).toMatchObject({ day: 1, col: 1, row: 0, state: "done" });
    expect(c.days.filter((d) => d.state === "missed").map((d) => d.day)).toEqual([2, 3]);
    expect(c).toMatchObject({ rows: 5, done: 1, total: 3 });
  });

  it("no marca ni reclama lo no hecho en semana de torneo (es opcional)", () => {
    const c = card([s("2026-12-01", "done"), { ...s("2026-12-02", "planned"), optional: true }, { ...s("2026-12-03", "skipped"), optional: true }], "2026-12-20");
    expect(c.days.some((d) => d.state === "missed")).toBe(false);
    expect(c.total).toBe(1);
    expect(c.asks).toEqual([]);
  });

  it("muestra solo los torneos que faltan, en orden", () => {
    const t = (title: string, a: string, b = a) => ({ title, start_date: a, end_date: b, location: null });
    const c = card([], "2026-12-20", [], [t("Enero", "2027-01-08", "2027-01-10"), t("Pasado", "2026-12-05"), t("Navidad", "2026-12-23")]);
    expect(c.comps.map((x) => `${x.title} ${x.dates}`)).toEqual(["Navidad 23/12", "Enero 8/1 al 10/1"]);
  });

  it("felicita lo logrado", () => {
    const up = [e("2026-12-01", "Hip thrust", 50, 8), e("2026-12-12", "Hip thrust", 57.5, 8)];
    const week = ["07", "09", "11"].map((d) => s(`2026-12-${d}`, "done"));
    expect(card(week, "2026-12-20", up).wins).toEqual(["Cumpliste el 100 % de lo planificado.", "1 semana completa, sin saltear nada.", "Subiste de 50 a 57,5 kg en hip thrust."]);
    expect(card([s("2026-12-01", "done"), s("2026-12-02", "skipped")], "2026-12-20").wins).toEqual(["Sumaste 1 entrenamiento."]);
    expect(card([], "2026-12-20").wins).toEqual([]);
  });

  it("pide lo que falta: faltas, registro y kilos", () => {
    const c = card([s("2026-12-01", "done"), s("2026-12-02", "done"), s("2026-12-03", "skipped"), s("2026-12-04", "planned"), s("2026-12-07", "planned")], "2026-12-20");
    expect(c.asks).toEqual([
      "No saltear sesiones: faltó 1. Si una semana no llegás, avisame y la acomodamos.",
      "Marcar cada sesión al terminar: quedaron 2 sin registrar.",
      "Anotar los kilos de cada ejercicio, así te ajusto las cargas.",
    ]);
  });

  it("pide superar un básico estancado, salvo lesión, dolor o torneo cerca", () => {
    const flat = [e("2026-12-01", "Polea al pecho", 70, 10), e("2026-12-12", "Polea al pecho", 65, 10)];
    const goal = "Superar los 70 kg en polea al pecho.";
    const build = (extra: Partial<Parameters<typeof buildMonthCard>[0]> = {}, pain = false) =>
      buildMonthCard({
        report: buildReport({ month: "2026-12", today: "2026-12-20", sessions: [{ ...s("2026-12-01", "done"), pain }], prevSessions: [], lifts: [], challenges: [] }),
        name: "Ana",
        firstName: "Ana",
        today: "2026-12-20",
        entries: flat,
        competitions: [],
        ...extra,
      }).asks;
    expect(build()).toContain(goal);
    // 72 y después 55: el primero fue un peso de prueba, no una marca.
    expect(build({ entries: [e("2026-12-01", "Polea al pecho", 72, 12), e("2026-12-15", "Polea al pecho", 55, 8)] }).join()).not.toContain("Superar");
    expect(build({ injured: true })).not.toContain(goal);
    expect(build({}, true)).not.toContain(goal);
    expect(build({ competitions: [{ title: "Copa", start_date: "2026-12-28", end_date: "2026-12-29", location: null }] })).not.toContain(goal);
  });

  it("cierre según la constancia", () => {
    expect(card([s("2026-12-01", "done")], "2026-12-20").note).toBe("¡Muy buen mes, Ana! Sigamos así.");
    expect(card([s("2026-12-01", "done"), s("2026-12-02", "skipped"), s("2026-12-03", "skipped")], "2026-12-20").note).toContain("más constancia");
    expect(card([], "2026-12-20").note).toContain("retomemos");
  });
});
