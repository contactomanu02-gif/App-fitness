import { describe, expect, it } from "vitest";
import { tipMaker, withWeight } from "./session-tips";

const item = (over: { notes?: string | null; load?: string | null; name?: string } = {}) => ({
  reps: "8 c/lado",
  load: over.load ?? null,
  notes: over.notes ?? null,
  exercises: { id: "e1", name: over.name ?? "Estocada lateral", category: "fuerza", equipment: ["Mancuernas", "Solo peso corporal"] },
});

describe("ejercicios indicados sin peso", () => {
  it("no pide ni sugiere kilos si el entrenador lo indicó sin peso", () => {
    const tipFor = tipMaker(70, { sentadilla: 120 }, {});
    for (const it of [
      item({ notes: "sin peso" }),
      item({ notes: "Sin peso." }),
      item({ notes: "Sin peso, pie de atrás en un banco o silla", name: "Sentadilla búlgara" }),
      item({ notes: "Solo con peso corporal" }),
    ]) {
      expect(withWeight(it)).toBe(false);
      expect(tipFor(it)).toBeNull();
    }
  });

  it("sigue sugiriendo kilos en el resto", () => {
    const tipFor = tipMaker(70, { sentadilla: 120 }, {});
    for (const it of [
      item(),
      item({ notes: "Paso largo, sin arquear la espalda" }),
      item({ notes: "Sin peso en el talón de atrás" }),
      item({ notes: "Si molesta la rodilla, hacelo sin peso" }),
      item({ load: "peso corporal", notes: "Si salen fáciles, sumá lastre" }),
      item({ load: "liviana" }),
    ]) {
      expect(withWeight(it)).toBe(true);
      expect(tipFor(it)?.kg).not.toBeNull();
    }
  });
});
