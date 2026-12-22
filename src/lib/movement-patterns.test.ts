import { describe, it, expect } from "vitest";
import { movementPattern, patternDistance, rankAlternatives, PATTERNS, type AltCandidate } from "@/lib/shared/movement-patterns";

const ex = (id: string, name: string, category = "fuerza", muscle_groups: string[] = [], equipment: string[] = []): AltCandidate => ({ id, name, category, muscle_groups, equipment });

describe("patrón de movimiento", () => {
  it("clasifica por nombre", () => {
    expect(movementPattern(ex("1", "Sentadilla con barra"))).toBe("rodilla");
    expect(movementPattern(ex("1", "Sentadilla con salto", "potencia"))).toBe("salto");
    expect(movementPattern(ex("1", "Sentadilla profunda con palo arriba", "movilidad"))).toBe("mov_pierna");
    expect(movementPattern(ex("1", "Press plano con barra"))).toBe("empuje_h");
    expect(movementPattern(ex("1", "Press militar con mancuernas"))).toBe("empuje_v");
    expect(movementPattern(ex("1", "Polea al pecho"))).toBe("traccion_v");
    expect(movementPattern(ex("1", "Remo en plancha con mancuerna", "core"))).toBe("traccion_h");
    expect(movementPattern(ex("1", "Peso muerto rumano"))).toBe("bisagra");
    expect(movementPattern(ex("1", "Tríceps en plancha"))).toBe("triceps");
    expect(movementPattern(ex("1", "Abducción en máquina"))).toBe("abductores");
    expect(movementPattern(ex("1", "Aducción en máquina"))).toBe("aductores");
    expect(movementPattern(ex("1", "Lanzamiento rotacional en contra del swing", "potencia"))).toBe("rotacional_pot");
    expect(movementPattern(ex("1", "Swing ruso con pesa rusa", "potencia"))).toBe("potencia_cadera");
    expect(movementPattern(ex("1", "Drill del paso (step drill)", "velocidad"))).toBe("swing");
    expect(movementPattern(ex("1", "Drill de bombeo (pump drill)", "velocidad"))).toBe("swing");
    expect(movementPattern(ex("1", "Swings con palo pesado", "velocidad"))).toBe("swing");
    // Potencia: aunque nombren la sentadilla, el peso muerto o el remo, no son variantes de los de fuerza
    expect(movementPattern(ex("1", "Lanzamiento de pecho desde sentadilla búlgara", "potencia"))).toBe("pase_pecho");
    expect(movementPattern(ex("1", "Lanzamiento de pecho con salto", "potencia"))).toBe("potencia_cadera");
    expect(movementPattern(ex("1", "Remo explosivo con banda en postura de golf", "potencia"))).toBe("rotacional_pot");
    expect(movementPattern(ex("1", "Slam desde peso muerto a una pierna", "potencia"))).toBe("potencia_arriba");
    expect(movementPattern(ex("1", "Slam rotacional con lanzamiento lateral", "potencia"))).toBe("rotacional_pot");
    expect(movementPattern(ex("1", "Salto a una pierna desde sentado con pelota", "potencia"))).toBe("salto");
  });

  it("ejercicios propios sin nombre conocido: usa el grupo muscular", () => {
    expect(movementPattern(ex("1", "Mi ejercicio raro", "fuerza", ["Pectorales"]))).toBe("empuje_h");
    expect(movementPattern(ex("1", "Otro invento", "movilidad", ["Tobillo"]))).toBe("mov_pierna");
    expect(movementPattern(ex("1", "Zzz", "core"))).toBe("core_antiext");
  });

  it("los parientes son siempre de la misma parte del cuerpo (salvo pase de pecho ↔ press)", () => {
    for (const [p, def] of Object.entries(PATTERNS))
      for (const r of def.related) {
        if (p === "pase_pecho") continue;
        expect(PATTERNS[r].region, `${p} → ${r}`).toBe(def.region);
      }
  });

  it("nunca ofrece otra parte del cuerpo", () => {
    expect(patternDistance("rodilla", "empuje_h")).toBeNull();
    expect(patternDistance("empuje_h", "traccion_h")).toBe(2);
    expect(patternDistance("cardio", "velocidad")).toBeNull();
    const all = [
      ex("a", "Sentadilla goblet", "fuerza", ["Cuádriceps", "Glúteos"], ["Mancuernas"]),
      ex("b", "Prensa", "fuerza", ["Cuádriceps", "Glúteos"], ["Máquinas de gimnasio"]),
      ex("c", "Press plano con barra", "fuerza", ["Pectorales"], ["Barra y discos"]),
      ex("d", "Remo con barra", "fuerza", ["Dorsales"], ["Barra y discos"]),
      ex("e", "Estocada frontal", "fuerza", ["Cuádriceps", "Glúteos"], ["Solo peso corporal"]),
      ex("f", "Peso muerto rumano", "fuerza", ["Isquiotibiales"], ["Barra y discos"]),
      ex("g", "Sentadilla con barra", "fuerza", ["Cuádriceps", "Glúteos"], ["Barra y discos", "Rack"]),
    ];
    const alts = rankAlternatives(all[6], all).map((a) => a.name);
    expect(alts).toEqual(["Sentadilla goblet", "Estocada frontal", "Prensa"]);
    // Lo que ya está en la sesión no se ofrece
    expect(rankAlternatives(all[6], all, { exclude: ["b"] }).map((a) => a.name)).toEqual(["Sentadilla goblet", "Estocada frontal", "Peso muerto rumano"]);
    // Buscando, la misma parte del cuerpo sí; otra, nunca
    expect(rankAlternatives(all[6], all, { term: "peso muerto" }).map((a) => a.name)).toEqual(["Peso muerto rumano"]);
    expect(rankAlternatives(all[6], all, { term: "press" })).toEqual([]);
  });
});
