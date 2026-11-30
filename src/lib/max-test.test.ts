import { describe, it, expect } from "vitest";
import { agoText, change, parseMaxTestForm, pctTable, retestStatus, testMax, testMaxes } from "./max-test";
import { combinedMaxes, loadTip, mergeMaxes } from "./intensity";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

const form = (o: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
};

describe("test de máximos", () => {
  it("1 repetición es el máximo real; con más se estima (Wathan)", () => {
    expect(testMax(100, 1)).toBe(100);
    expect(testMax(100, 5)).toBe(116.6);
    expect(testMax(80, 3)).toBeGreaterThan(80);
  });

  it("lee el formulario: sin kilos no se guarda, sin repeticiones es 1", () => {
    const r = parseMaxTestForm(form({ date: "2026-11-30", ex: [A, B, "no-es-id"], kg_A: "x", [`kg_${A}`]: "102,5", [`reps_${A}`]: "", [`kg_${B}`]: "" }));
    expect(r).toEqual({ date: "2026-11-30", notes: "", items: [{ exercise_id: A, weight_kg: 102.5, reps: 1 }] });
    expect(parseMaxTestForm(form({ date: "2026-11-30", ex: [A], [`kg_${A}`]: "" }))).toEqual({ error: "Cargá los kilos de al menos un ejercicio." });
    expect(parseMaxTestForm(form({ date: "", ex: [A], [`kg_${A}`]: "80" }))).toEqual({ error: "Elegí la fecha del test." });
    const bad = parseMaxTestForm(form({ date: "2026-11-30", ex: [A], [`name_${A}`]: "Sentadilla con barra", [`kg_${A}`]: "80", [`reps_${A}`]: "15" }));
    expect(bad).toEqual({ error: "Sentadilla con barra: las repeticiones van de 1 a 10." });
    expect(parseMaxTestForm(form({ date: "2026-11-30", ex: [A], [`kg_${A}`]: "900" }))).toHaveProperty("error");
  });

  it("tabla de % redondeada a lo que se puede cargar", () => {
    const t = pctTable(100);
    expect(t.find((c) => c.pct === 80)?.kg).toBe(80);
    expect(pctTable(117, 2.5).find((c) => c.pct === 75)?.kg).toBe(87.5);
    expect(pctTable(30, 1).find((c) => c.pct === 65)?.kg).toBe(20);
  });

  it("re-test cada 6 semanas", () => {
    expect(retestStatus(null, "2026-11-30")).toEqual({ days: null, due: true, never: true });
    expect(retestStatus("2026-11-01", "2026-11-30")).toEqual({ days: 29, due: false, never: false });
    expect(retestStatus("2026-10-19", "2026-11-30").due).toBe(true);
    expect(agoText(0)).toBe("hoy");
    expect(agoText(21)).toBe("hace 3 semanas");
    expect(change(100, 110)).toEqual({ kg: 10, pct: 10 });
    expect(change(null, 110)).toBeNull();
  });

  it("el test manda sobre los kilos sugeridos hasta que haya algo más nuevo", () => {
    const tests = testMaxes([
      { exercise_id: "sq", weight_kg: 100, reps: 3, est_max_kg: 107.9, max_tests: { tested_on: "2026-10-01" }, exercises: { name: "Sentadilla con barra" } },
      { exercise_id: "sq", weight_kg: 110, reps: 1, est_max_kg: 110, max_tests: { tested_on: "2026-11-20" }, exercises: { name: "Sentadilla con barra" } },
      { exercise_id: "pm", weight_kg: 120, reps: 1, est_max_kg: 120, max_tests: { tested_on: "2026-11-20" }, exercises: { name: "Peso muerto con barra" } },
    ]);
    expect(tests.sq).toMatchObject({ max: 110, kg: 110, reps: 1, date: "2026-11-20", source: "test" });
    // Lo que anotó en una sesión vieja no pisa el test; una más nueva sí.
    const logs = { sq: { max: 95, kg: 80, date: "2026-11-10", name: "Sentadilla con barra" }, pm: { max: 130, kg: 100, date: "2026-11-25", name: "Peso muerto con barra" } };
    const own = mergeMaxes(tests, logs);
    expect(own.sq.max).toBe(110);
    expect(own.pm.max).toBe(130);
    // Mismo día: gana el test
    expect(mergeMaxes(tests, { sq: { ...logs.sq, date: "2026-11-20" } }).sq.source).toBe("test");
    // El básico del test también calcula los parecidos (sentadilla frontal = 80 % de la sentadilla)
    const maxes = combinedMaxes([], own);
    expect(maxes.sentadilla).toBe(110);
    const tip = loadTip({ pct: 80, reps: "5", name: "Sentadilla frontal", maxes, own: null });
    expect(tip?.kg?.to).toBe(70);
    // Y en el mismo ejercicio, los kilos salen directo del test
    expect(loadTip({ pct: 75, reps: "6", name: "Sentadilla con barra", maxes, own: own.sq })?.kg).toEqual({ from: 77.5, to: 82.5, perHand: false });
  });
});
