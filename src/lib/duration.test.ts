import { describe, expect, it } from "vitest";
import { blocksFrom, durationWarning, estimateMinutes, workOf } from "./duration";

const it_ = (name: string, category: string, sets: number, reps: string, group: string) => ({ name, category, sets, reps, group });
const A = [it_("Abdominales cortos (crunch)", "core", 3, "15", "A"), it_("Abdominal bicicleta", "core", 3, "15 (contá cada lado)", "A"), it_("Superman", "core", 3, "20", "A")];
const B = [it_("Sentadilla sin peso", "fuerza", 2, "12", "B"), it_("Estocada frontal", "fuerza", 2, "8 c/pierna", "B"), it_("Estocada lateral", "fuerza", 2, "8 c/lado", "B")];
const B4 = [...B, it_("Rotación de cadera 90/90", "movilidad", 2, "6 c/lado", "B")];
const C = [it_("Sentadilla con barra", "fuerza", 3, "12", "C"), it_("Press plano con barra", "fuerza", 3, "12", "C"), it_("Remo sentado en polea", "fuerza", 3, "12", "C")];
const D = [it_("Prensa", "fuerza", 3, "12", "D"), it_("Press de hombros en máquina", "fuerza", 3, "12", "D"), it_("Camilla de isquiotibiales", "fuerza", 3, "12", "D")];
const E = [it_("Extensión de cuádriceps en máquina", "fuerza", 3, "15", "E"), it_("Aperturas en máquina", "fuerza", 3, "15", "E"), it_("Face pull", "fuerza", 3, "15", "E")];

describe("duración real", () => {
  it("lee repeticiones, tiempo y distancia", () => {
    expect(workOf("8 c/pierna")).toEqual({ n: 16, timed: false });
    expect(workOf("10 por lado")).toEqual({ n: 20, timed: false });
    expect(workOf("30 s c/lado")).toEqual({ n: 60, timed: true });
    expect(workOf("2 min")).toEqual({ n: 120, timed: true });
    expect(workOf("30 m").timed).toBe(true);
  });
  it("16 ejercicios de hipertrofia no entran en 60 min; 12 sí", () => {
    expect(estimateMinutes(blocksFrom([...A, ...B4, ...C, ...D, ...E]), 65)).toBe(71);
    expect(estimateMinutes(blocksFrom([...A, ...B, ...C, ...D]), 65)).toBe(51);
  });
  it("fuerza máxima: con 9 ejercicios ya lleva unos 40 min por los descansos", () => {
    const F = [it_("Sentadilla con barra", "fuerza", 5, "4", "C"), it_("Salto al cajón", "potencia", 5, "3", "C"), it_("Press plano con barra", "fuerza", 5, "4", "C")];
    expect(estimateMinutes(blocksFrom([...A, ...B, ...F]), 87)).toBe(41);
  });
  it("calor dentro de la zona media: el bloque siguiente de máquinas cuenta como fuerza", () => {
    const AC = [...A, it_("Sentadilla sin peso", "fuerza", 3, "15", "A")];
    const b = blocksFrom([...AC, ...D, ...E]);
    expect(b.map((x) => !!x.warm)).toEqual([true, false, false]);
  });
  it("avisa solo si se pasa por más de 5 min", () => {
    expect(durationWarning(64, 60)).toBeNull();
    expect(durationWarning(71, 60)).toContain("unos 71 min");
    expect(durationWarning(50, null)).toBeNull();
  });
});
