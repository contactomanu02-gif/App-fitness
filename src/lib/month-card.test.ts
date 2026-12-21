import { describe, expect, it } from "vitest";
import { buildMonthCard, cardLifts, suggestedNote, type KgEntry } from "./month-card";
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
  it("dice «de cuántas» solo si registró la mayoría", () => {
    expect(card([s("2026-12-01", "done"), s("2026-12-02", "done"), s("2026-12-03", "planned")], "2026-12-20").total).toBe(3);
    expect(card([s("2026-12-01", "done"), s("2026-12-02", "planned"), s("2026-12-03", "planned")], "2026-12-20").total).toBeNull();
  });

  it("no lleva faltas y ubica los días en su columna", () => {
    const c = card([s("2026-12-01", "done"), s("2026-12-02", "skipped"), s("2026-12-03", "planned")], "2026-12-20");
    expect(c.days[0]).toMatchObject({ day: 1, col: 1, row: 0, state: "done" });
    expect(c.days[1].state).toBeNull();
    expect(c.days[2].state).toBeNull();
    expect(c.rows).toBe(5);
  });

  it("muestra solo los torneos que faltan, en orden", () => {
    const t = (title: string, a: string, b = a) => ({ title, start_date: a, end_date: b, location: null });
    const c = card([], "2026-12-20", [], [t("Enero", "2027-01-08", "2027-01-10"), t("Pasado", "2026-12-05"), t("Navidad", "2026-12-23")]);
    expect(c.comps.map((x) => `${x.title} ${x.dates}`)).toEqual(["Navidad 23/12", "Enero 8/1 al 10/1"]);
  });

  it("mensaje sugerido: mes cerrado, en curso y sin registros", () => {
    const up = [e("2026-12-01", "Hip thrust", 50, 8), e("2026-12-12", "Hip thrust", 57.5, 8)];
    expect(suggestedNote(card([s("2026-12-01", "done")], "2027-01-02", up))).toBe("Ana, cerraste diciembre con 1 entrenamiento. En hip thrust pasaste de 50 a 57,5 kg. ¡Seguimos sumando!");
    expect(suggestedNote(card([s("2026-12-01", "done")], "2026-12-10"))).toContain("llevás 1 entrenamiento en diciembre");
    expect(suggestedNote(card([], "2027-01-02"))).toContain("no quedaron entrenamientos marcados");
  });
});
