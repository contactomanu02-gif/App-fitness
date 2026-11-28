import { describe, expect, it } from "vitest";
import { blockedDays, clashes, proposeMoves, setsFor } from "./tournament-fit";

const comp = (start: string, importance: number, end = start) => ({ id: start, title: `Torneo ${start}`, start_date: start, end_date: end, importance });
const s = (id: string, date: string, status = "planned") => ({ id, date, status, name: `S${id}` });
// 2026-12-07 es lunes
const today = "2026-12-01";

describe("torneos que pisan la planificación", () => {
  it("detecta solo las sesiones pendientes en días de torneo", () => {
    const sessions = [s("1", "2026-12-07"), s("2", "2026-12-09"), s("3", "2026-12-11", "done"), s("4", "2026-12-12")];
    const c = clashes(today, sessions, [comp("2026-12-11", 4, "2026-12-13")]);
    expect(c.map((x) => x.s.id)).toEqual(["4"]);
  });

  it("la sesión del día antes de un torneo importante también se acomoda (ese día es activación)", () => {
    const c = clashes(today, [s("1", "2026-12-10"), s("2", "2026-12-17")], [comp("2026-12-11", 4), comp("2026-12-18", 2)]);
    expect(c.map((x) => [x.s.id, x.kind])).toEqual([["1", "activacion"]]);
  });

  it("mueve al día libre más cercano antes del torneo, nunca al día anterior", () => {
    // lun-mie-vie; torneo de 4 estrellas el viernes 11
    const sessions = [s("1", "2026-12-07"), s("2", "2026-12-09"), s("3", "2026-12-11")];
    const m = proposeMoves(today, sessions, [comp("2026-12-11", 4)], [1, 3, 5]);
    expect(m).toHaveLength(1);
    expect(m[0].to).not.toBe("2026-12-10"); // jueves = activación
    expect(m[0].to).not.toBe("2026-12-12"); // sábado = recuperación
    expect(m[0].to).toBe("2026-12-13");
  });

  it("si no queda lugar en la semana, lo avisa", () => {
    const sessions = ["07", "08", "09", "10", "11", "12", "13"].map((d, i) => s(String(i), `2026-12-${d}`));
    const m = proposeMoves(today, sessions, [comp("2026-12-11", 2)]);
    expect(m[0].to).toBeNull();
  });

  it("torneo de rodaje: el día anterior queda libre para entrenar", () => {
    expect(blockedDays([comp("2026-12-11", 2)]).has("2026-12-10")).toBe(false);
    expect(blockedDays([comp("2026-12-11", 3)]).has("2026-12-10")).toBe(true);
  });

  it("series: descarga 2 o 3, torneo la mitad", () => {
    expect([5, 4, 3, 2, 1].map((n) => setsFor(n, "descarga"))).toEqual([3, 3, 2, 2, 1]);
    expect([5, 4, 3, 1].map((n) => setsFor(n, "torneo"))).toEqual([3, 2, 2, 1]);
    expect(setsFor(4, "normal")).toBe(4);
  });
});
