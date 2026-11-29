import { describe, it, expect, beforeAll } from "vitest";
import { newCoach } from "./helpers";
import { addDays, nextMonday, todayISO } from "@/lib/dates";

type Coach = Awaited<ReturnType<typeof newCoach>>;

// Siempre a futuro: el lunes que viene + 7 (las funciones no tocan días pasados).
const mon = addDays(nextMonday(todayISO()), 7);

describe("torneos sin perder la planificación", () => {
  let a: Coach;
  let other: Coach;
  let ath: string;
  let tpl: string;

  beforeAll(async () => {
    a = await newCoach("torneoplan");
    other = await newCoach("intruso");
    const { data: ex } = await a.client.from("exercises").select("id").limit(2);
    const { data: w } = await a.client.from("workouts").insert({ org_id: a.orgId, name: "Fuerza A", intensity_pct: 80 }).select("id").single();
    tpl = w!.id;
    await a.client.from("workout_items").insert([
      { workout_id: tpl, org_id: a.orgId, exercise_id: ex![0].id, sort_order: 0, sets: 4, reps: "6" },
      { workout_id: tpl, org_id: a.orgId, exercise_id: ex![1].id, sort_order: 1, sets: 3, reps: "10" },
    ]);
    const { data: at } = await a.client.from("athletes").insert({ org_id: a.orgId, first_name: "Golfista" }).select("id").single();
    ath = at!.id;
    // lunes, miércoles y viernes, 3 semanas
    const { error } = await a.client.rpc("assign_workout", { p_workout: tpl, p_athletes: [ath], p_start: mon, p_weekdays: [1, 3, 5], p_weeks: 3 });
    expect(error).toBeNull();
  });

  const rows = async () => {
    const { data } = await a.client
      .from("scheduled_workouts")
      .select("id, date, original_date, workouts(intensity_pct, plan_adjusted, workout_items(sets, original_sets, sort_order))")
      .eq("athlete_id", ath)
      .order("date");
    return data!.map((r) => {
      const w = r.workouts as unknown as { intensity_pct: number; plan_adjusted: boolean; workout_items: { sets: number; sort_order: number }[] };
      return { id: r.id, date: r.date, original: r.original_date, pct: w.intensity_pct, sets: w.workout_items.sort((x, y) => x.sort_order - y.sort_order).map((i) => i.sets) };
    });
  };

  it("mueve una sesión y guarda el día original", async () => {
    const before = await rows();
    const wed = before.find((r) => r.date === addDays(mon, 2))!;
    const { data: n, error } = await a.client.rpc("move_sessions", { p_athlete: ath, p_moves: [{ id: wed.id, date: addDays(mon, 1) }] });
    expect(error).toBeNull();
    expect(n).toBe(1);
    const after = (await rows()).find((r) => r.id === wed.id)!;
    expect([after.date, after.original]).toEqual([addDays(mon, 1), addDays(mon, 2)]);
  });

  it("el plan baja las series en descarga y semana de torneo, sin acumular", async () => {
    const weeks = [
      { start: mon, pct: 70, volume: "descarga" },
      { start: addDays(mon, 7), pct: 80, volume: "torneo" },
    ];
    for (let i = 0; i < 2; i++) {
      const { error } = await a.client.rpc("apply_week_plan", { p_athlete: ath, p_weeks: weeks });
      expect(error).toBeNull();
    }
    const r = await rows();
    const w1 = r.filter((x) => x.date < addDays(mon, 7));
    const w2 = r.filter((x) => x.date >= addDays(mon, 7) && x.date < addDays(mon, 14));
    const w3 = r.filter((x) => x.date >= addDays(mon, 14));
    expect(w1.every((x) => x.pct === 70 && x.sets.join() === "3,2")).toBe(true);
    expect(w2.every((x) => x.pct === 80 && x.sets.join() === "2,2")).toBe(true);
    expect(w3.every((x) => x.pct === 80 && x.sets.join() === "4,3")).toBe(true);
    // volver a semana normal devuelve las series
    await a.client.rpc("apply_week_plan", { p_athlete: ath, p_weeks: [{ start: mon, pct: 75, volume: "normal" }] });
    expect((await rows()).filter((x) => x.date < addDays(mon, 7)).every((x) => x.sets.join() === "4,3" && x.pct === 75)).toBe(true);
  });

  it("cap solo baja y restore vuelve a lo de la planificación", async () => {
    const w3 = addDays(mon, 14);
    const pcts = async () => (await rows()).filter((x) => x.date >= w3 && x.date < addDays(w3, 7)).map((x) => x.pct);
    await a.client.rpc("apply_week_plan", { p_athlete: ath, p_weeks: [{ start: w3, pct: 90, volume: "normal", mode: "cap" }] });
    expect(await pcts()).toEqual([80, 80, 80]); // no sube
    await a.client.rpc("apply_week_plan", { p_athlete: ath, p_weeks: [{ start: w3, pct: 65, volume: "descarga", mode: "cap" }] });
    expect(await pcts()).toEqual([65, 65, 65]);
    await a.client.rpc("apply_week_plan", { p_athlete: ath, p_weeks: [{ start: w3, pct: 80, volume: "normal", mode: "restore" }] });
    const r = (await rows()).filter((x) => x.date >= w3 && x.date < addDays(w3, 7));
    expect(r.every((x) => x.pct === 80 && x.sets.join() === "4,3")).toBe(true);
    const { error } = await a.client.rpc("apply_week_plan", { p_athlete: ath, p_weeks: [{ start: w3, pct: 80, volume: "normal", mode: "otro" }] });
    expect(error).not.toBeNull();
  });

  it("corre la planificación una semana", async () => {
    const before = await rows();
    const { data: n } = await a.client.rpc("shift_plan", { p_athlete: ath, p_from: addDays(mon, 14), p_days: 7 });
    expect(n).toBe(3);
    const after = await rows();
    expect(after.filter((x) => x.date >= addDays(mon, 21)).length).toBe(3);
    expect(after.length).toBe(before.length);
  });

  it("lo ya entrenado no se mueve", async () => {
    const r = await rows();
    await a.client.from("scheduled_workouts").update({ status: "done" }).eq("id", r[0].id);
    const { data: n } = await a.client.rpc("move_sessions", { p_athlete: ath, p_moves: [{ id: r[0].id, date: addDays(mon, 6) }] });
    expect(n).toBe(0);
    await a.client.from("scheduled_workouts").update({ status: "planned" }).eq("id", r[0].id);
  });

  it("otro entrenador no puede tocar la planificación", async () => {
    for (const [fn, args] of [
      ["move_sessions", { p_athlete: ath, p_moves: [] }],
      ["shift_plan", { p_athlete: ath, p_from: mon, p_days: 7 }],
      ["restore_plan", { p_athlete: ath }],
      ["apply_week_plan", { p_athlete: ath, p_weeks: [] }],
    ] as const) {
      const { error } = await other.client.rpc(fn, args as never);
      expect(error?.message).toContain("forbidden");
    }
  });

  it("volver a la original deja todo como estaba", async () => {
    const { data: changes } = await a.client.rpc("plan_changes", { p_athlete: ath });
    expect(changes).toBeGreaterThan(0);
    const { error } = await a.client.rpc("restore_plan", { p_athlete: ath });
    expect(error).toBeNull();
    const r = await rows();
    const expected = [0, 2, 4, 7, 9, 11, 14, 16, 18].map((d) => addDays(mon, d));
    expect(r.map((x) => x.date)).toEqual(expected);
    expect(r.every((x) => x.pct === 80 && x.sets.join() === "4,3" && x.original === null)).toBe(true);
    const { data: left } = await a.client.rpc("plan_changes", { p_athlete: ath });
    expect(left).toBe(0);
  });
});
