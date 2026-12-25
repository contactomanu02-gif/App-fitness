import { describe, expect, it } from "vitest";
import { homeCookie, homeOf, readHomeCookie } from "./home";

describe("inicio de cada persona", () => {
  it("entrenador al panel (aunque también sea alumno), alumno a su app, sin espacio a la bienvenida", () => {
    expect(homeOf(["owner"])).toBe("/panel");
    expect(homeOf(["athlete", "coach"])).toBe("/panel");
    expect(homeOf(["athlete"])).toBe("/app");
    expect(homeOf([])).toBe("/bienvenida");
  });

  it("lo guardado vale solo para la misma persona y nunca lleva a otro lado", () => {
    expect(readHomeCookie(homeCookie("u1", "/panel"), "u1")).toBe("/panel");
    expect(readHomeCookie(homeCookie("u1", "/app"), "u1")).toBe("/app");
    expect(readHomeCookie(homeCookie("u1", "/app"), "u2")).toBeNull();
    expect(readHomeCookie(homeCookie("u1", "/bienvenida"), "u1")).toBeNull();
    expect(readHomeCookie("u1.//sitio-malo.com", "u1")).toBeNull();
    expect(readHomeCookie(undefined, "u1")).toBeNull();
  });
});
