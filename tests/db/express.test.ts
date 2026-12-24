import { beforeAll, describe, expect, it } from "vitest";
import { admin, anon, newCoach } from "./helpers";
import { addDays, todayISO } from "../../src/lib/dates";
import { blocksFrom, estimateMinutes } from "../../src/lib/duration";

type Item = { sets: number; reps: string; group_label: string; exercises: { name: string; category: string } };
type Coach = Awaited<ReturnType<typeof newCoach>>;

describe("Rutinas Express", () => {
  let a: Coach;
  let b: Coach;
  let ath: { id: string; c: ReturnType<typeof anon> };
  let ath2: { id: string; c: ReturnType<typeof anon> };
  let id: string;
  const today = todayISO();

  const mk = async (coach: Coach) => {
    const email = `exp-${Math.random().toString(36).slice(2, 8)}@test.local`;
    const { data: row } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: "Leo", last_name: "Paz", email }).select("id").single();
    const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: row!.id });
    await admin.auth.admin.createUser({ email, password: "clave-segura-123", email_confirm: true });
    const c = anon();
    await c.auth.signInWithPassword({ email, password: "clave-segura-123" });
    await c.rpc("accept_invitation", { p_token: token });
    return { id: row!.id as string, c };
  };

  beforeAll(async () => {
    a = await newCoach("exp-a");
    b = await newCoach("exp-b");
    ath = await mk(a);
    ath2 = await mk(b);
    const { data } = await a.client.from("workouts").select("id").eq("express", "movilidad").order("sort_order").limit(1).single();
    id = data!.id;
  });

  it("cada espacio arranca con 16 rutinas cortas que entran en el tiempo que dicen", async () => {
    const { data } = await a.client
      .from("workouts")
      .select("name, est_duration_min, express, workout_items(sort_order, sets, reps, group_label, exercises(name, category))")
      .eq("org_id", a.orgId)
      .not("express", "is", null);
    expect(data).toHaveLength(16);
    expect(new Set(data!.map((w) => w.express)).size).toBe(6);
    for (const w of data!) {
      expect(w.est_duration_min!, w.name).toBeGreaterThanOrEqual(8);
      expect(w.est_duration_min!, w.name).toBeLessThanOrEqual(20);
      const groups = new Map<string, number>();
      for (const i of w.workout_items) groups.set(i.group_label!, (groups.get(i.group_label!) ?? 0) + 1);
      for (const n of groups.values()) expect([3, 4], w.name).toContain(n);
      const items = [...w.workout_items].sort((x, y) => x.sort_order - y.sort_order) as unknown as Item[];
      const real = estimateMinutes(blocksFrom(items.map((i) => ({ name: i.exercises.name, category: i.exercises.category, sets: i.sets, reps: i.reps, group: i.group_label }))), null);
      expect(Math.abs(real - w.est_duration_min!), `${w.name}: dice ${w.est_duration_min}, da ${real}`).toBeLessThanOrEqual(4);
      expect(JSON.stringify(w)).not.toMatch(/bal[oó]n|gemelo|pantorrilla/i);
    }
  });

  it("el alumno ve las de su entrenador con sus ejercicios, y no las de otro ni las sesiones sueltas", async () => {
    await a.client.from("workouts").insert({ org_id: a.orgId, name: "Suelta privada" });
    const { data } = await ath.c.from("workouts").select("org_id, express, workout_items(id)");
    expect(data).toHaveLength(16);
    expect(data!.every((w) => w.org_id === a.orgId && w.express && w.workout_items.length >= 3)).toBe(true);
    const { data: other } = await ath2.c.from("workout_items").select("id").eq("workout_id", id);
    expect(other).toEqual([]);
    const { data: nobody } = await anon().from("workouts").select("id");
    expect(nobody ?? []).toEqual([]);
  });

  it("el alumno no puede cambiarlas ni escribir su historial a mano", async () => {
    await ath.c.from("workouts").update({ name: "Trampa" }).eq("id", id);
    const { data } = await a.client.from("workouts").select("name").eq("id", id).single();
    expect(data!.name).toBe("Movilidad de cadera");
    expect((await ath.c.from("express_logs").insert({ org_id: a.orgId, athlete_id: ath.id, workout_id: id, name: "x", express: "movilidad", done_on: today })).error).not.toBeNull();
  });

  it("«La hice» cuenta una vez por día, se deshace y no toca el calendario", async () => {
    expect((await ath.c.rpc("log_express", { p_workout: id, p_day: today })).data).toBe(1);
    expect((await ath.c.rpc("log_express", { p_workout: id, p_day: today })).data).toBe(1);
    const { data: logs } = await a.client.from("express_logs").select("name, express, minutes").eq("athlete_id", ath.id);
    expect(logs).toEqual([{ name: "Movilidad de cadera", express: "movilidad", minutes: 10 }]);
    const { count } = await admin.from("scheduled_workouts").select("id", { count: "exact", head: true }).eq("athlete_id", ath.id);
    expect(count).toBe(0);
    await ath.c.rpc("undo_express", { p_workout: id, p_day: today });
    expect((await ath.c.from("express_logs").select("id")).data).toEqual([]);
  });

  it("rechaza días que no corresponden, sesiones comunes y rutinas de otro entrenador", async () => {
    for (const day of [addDays(today, -3), addDays(today, 2)]) expect((await ath.c.rpc("log_express", { p_workout: id, p_day: day })).error).not.toBeNull();
    const { data: loose } = await a.client.from("workouts").insert({ org_id: a.orgId, name: "Común" }).select("id").single();
    expect((await ath.c.rpc("log_express", { p_workout: loose!.id, p_day: today })).error).not.toBeNull();
    expect((await ath2.c.rpc("log_express", { p_workout: id, p_day: today })).error).not.toBeNull();
    expect((await anon().rpc("log_express", { p_workout: id, p_day: today })).error).not.toBeNull();
  });

  it("si se borra la rutina, el historial queda y nadie de afuera lo ve", async () => {
    await ath.c.rpc("log_express", { p_workout: id, p_day: today });
    expect((await b.client.from("express_logs").select("id").eq("athlete_id", ath.id)).data).toEqual([]);
    expect((await ath2.c.from("express_logs").select("id").eq("athlete_id", ath.id)).data).toEqual([]);
    expect((await a.client.from("workouts").delete().eq("id", id)).error).toBeNull();
    const { data } = await a.client.from("express_logs").select("workout_id, name").eq("athlete_id", ath.id);
    expect(data).toEqual([{ workout_id: null, name: "Movilidad de cadera" }]);
  });
});
