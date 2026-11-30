import { describe, it, expect } from "vitest";
import { loadWarnings, sessionLoad, weeklyLoad, type LoadSession } from "./weekly-load";
import { addDays } from "./dates";

const today = "2026-12-10"; // jueves; semana actual empieza el 7/12
const s = (date: string, sets: number, pct: number | null, status = "planned", rpe: number | null = null): LoadSession => ({
  date,
  status,
  pct,
  sets,
  rpe,
  minutes: rpe ? 50 : null,
  plannedMinutes: 60,
});

describe("carga semanal", () => {
  it("carga de una sesión = series × %", () => {
    expect(sessionLoad({ sets: 20, pct: 80 })).toBe(16);
    expect(sessionLoad({ sets: 20, pct: null })).toBe(12); // sin %: 60
  });

  it("separa planificada y hecha; hecha cuenta completa, modificada la mitad", () => {
    const w = weeklyLoad(today, [s("2026-11-30", 20, 80, "done", 7), s("2026-12-02", 20, 80, "partial", 8), s("2026-12-04", 20, 80, "skipped")], [], 1, 0);
    expect(w.map((x) => x.start)).toEqual(["2026-11-30", "2026-12-07"]);
    expect(w[0]).toMatchObject({ planned: 48, done: 24, sessions: 3, sets: 60, pct: 80, felt: 7 * 50 + 8 * 50, past: true, current: false });
    expect(w[1]).toMatchObject({ planned: 0, done: 0, current: true });
  });

  it("las semanas que vienen no tienen hecha y marcan torneos", () => {
    const comp = { id: "t", title: "Abierto", start_date: "2026-12-19", end_date: "2026-12-20", importance: 5 };
    const w = weeklyLoad(today, [s("2026-12-15", 10, 70)], [comp], 0, 1);
    expect(w[1]).toMatchObject({ start: "2026-12-14", done: null, planned: 7, past: false });
    expect(w[1].comps.map((c) => c.id)).toEqual(["t"]);
  });

  it("marca subidas fuertes sobre el promedio de las 4 anteriores", () => {
    const rows = [0, 1, 2, 3].map((i) => s(addDays("2026-11-09", i * 7), 20, 80, "done"));
    rows.push(s("2026-12-08", 40, 80)); // semana actual: 32 contra 16
    const w = weeklyLoad(today, rows, [], 4, 0);
    expect(w.at(-1)!.spike).toBe(true);
    expect(w.slice(0, -1).some((x) => x.spike)).toBe(false);
    expect(loadWarnings(today, w).map((x) => x.kind)).toEqual(["subida"]);
  });

  it("volver a cargar después de una descarga no es una subida", () => {
    const rows = [s("2026-11-09", 20, 80, "done"), s("2026-11-16", 20, 80, "done"), s("2026-11-23", 8, 60, "done"), s("2026-11-30", 8, 60, "done"), s("2026-12-08", 20, 80)];
    expect(weeklyLoad(today, rows, [], 4, 0).some((x) => x.spike)).toBe(false);
  });
});

describe("avisos de descarga", () => {
  const comp = { id: "t", title: "Abierto del Sur", start_date: "2027-01-09", end_date: "2027-01-10", importance: 5 };
  const weeks = (pre: number) => {
    const rows = [s("2026-12-15", 20, 80), s("2026-12-22", 20, 80), s("2026-12-29", 20, 80), s("2027-01-05", 10, 60)];
    rows[2] = s("2026-12-29", pre, 80);
    return weeklyLoad(today, rows, [comp], 0, 5);
  };
  it("avisa si la semana antes de un torneo importante no baja", () => {
    const out = loadWarnings(today, weeks(20));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: "sin-descarga", week: "2026-12-28" });
    expect(out[0].text).toContain("Abierto del Sur");
  });
  it("no avisa si hay descarga", () => {
    expect(loadWarnings(today, weeks(12))).toEqual([]);
  });
  it("torneos de rodaje (1-3 estrellas) no piden descarga", () => {
    const w = weeklyLoad(today, [s("2026-12-15", 20, 80), s("2026-12-22", 20, 80), s("2026-12-29", 20, 80)], [{ ...comp, importance: 3 }], 0, 5);
    expect(loadWarnings(today, w)).toEqual([]);
  });
});
