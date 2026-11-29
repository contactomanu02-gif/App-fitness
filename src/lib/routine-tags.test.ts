import { describe, expect, it } from "vitest";
import { anyFilter, cleanTags, dayOptions, daysLabel, matchesFilters, parseFilters } from "./routine-tags";

describe("etiquetas de rutinas", () => {
  it("limpia etiquetas desconocidas y ordena", () => {
    expect(cleanTags(["golf", "x", "pretemporada", "golf"])).toEqual(["pretemporada", "golf"]);
    expect(cleanTags(null)).toEqual([]);
  });

  it("lee los filtros de la dirección", () => {
    expect(parseFilters({ q: " fuerza ", momento: "pretemporada", nivel: "nada", dur: "corta" })).toEqual({
      q: "fuerza",
      dur: "corta",
      tags: ["pretemporada"],
    });
  });

  it("filtra por texto sin tildes, etiquetas, deporte general y duración", () => {
    const r = { name: "Potencia · Tren inferior", goal: "Saltos y lanzamientos", tags: ["potencia", "todos"], minutes: [30, 60] };
    expect(matchesFilters(r, { q: "lanzamíentos", tags: [] })).toBe(true);
    expect(matchesFilters(r, { tags: ["potencia", "rugby"] })).toBe(true);
    expect(matchesFilters(r, { tags: ["descarga"] })).toBe(false);
    expect(matchesFilters(r, { tags: [], dur: "corta" })).toBe(true);
    expect(matchesFilters(r, { tags: [], dur: "larga" })).toBe(false);
  });

  it("filtra planificaciones por días de entrenamiento por semana", () => {
    expect(parseFilters({ dias: "4" }).dias).toBe(4);
    expect(parseFilters({ dias: "9" }).dias).toBeUndefined();
    expect(parseFilters({ dias: "x" }).dias).toBeUndefined();
    const p = { name: "Fuerza · 4 días", goal: null, tags: [], days: 4 };
    expect(matchesFilters(p, { tags: [], dias: 4 })).toBe(true);
    expect(matchesFilters(p, { tags: [], dias: 3 })).toBe(false);
    expect(matchesFilters({ ...p, days: undefined }, { tags: [], dias: 4 })).toBe(false);
    expect(anyFilter({ tags: [], dias: 2 })).toBe(true);
    expect(anyFilter({ tags: [] })).toBe(false);
    expect(dayOptions([{ days: 5 }, { days: 2 }, { days: 0 }, {}, { days: 2 }])).toEqual([2, 5]);
    expect(daysLabel(1)).toBe("1 día por semana");
    expect(daysLabel(3)).toBe("3 días por semana");
  });
});
