import { describe, it, expect, afterAll } from "vitest";
import { admin, newCoach, newUser, setCoachSignup } from "./helpers";

async function linked(name: string) {
  const coach = await newCoach(`coach-${name}`);
  const u = await newUser(name);
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: name, email: u.email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  const { error } = await u.client.rpc("accept_invitation", { p_token: token });
  expect(error).toBeNull();
  return { coach, u, id: ath!.id as string };
}

describe("accesos", () => {
  afterAll(() => setCoachSignup(true));

  it("al archivar, el alumno deja de ver y cargar datos; al reactivar, vuelve todo", async () => {
    const { coach, u, id } = await linked("pausa");
    const s = coach.client;
    const { data: ex } = await s.from("exercises").insert({ org_id: coach.orgId, name: "Propio", category: "fuerza" }).select("id").single();
    const { data: prog } = await s.from("programs").insert({ org_id: coach.orgId, athlete_id: id, name: "Plan", status: "active" }).select("id").single();
    const { data: w } = await s.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza" }).select("id").single();
    await s.rpc("save_workout", { p_workout: w!.id, p_data: { name: "Fuerza", items: [{ exercise_id: ex!.id, sets: "3", reps: "8" }] } });
    const { error: asg } = await s.rpc("assign_workout", { p_workout: w!.id, p_athletes: [id], p_start: "2026-12-01", p_weekdays: [2], p_weeks: 1 });
    expect(asg).toBeNull();
    await s.from("injuries").insert({ org_id: coach.orgId, athlete_id: id, body_area: "Hombro" });

    const tables = ["programs", "scheduled_workouts", "workouts", "workout_items", "injuries", "organizations"] as const;
    const counts = async () => Promise.all(tables.map(async (t) => (await u.client.from(t).select("*")).data?.length ?? 0));
    const own = async () => (await u.client.from("exercises").select("id").eq("id", ex!.id)).data?.length;
    const before = await counts();
    before.forEach((n, i) => expect(n, tables[i]).toBeGreaterThan(0));
    expect(await own()).toBe(1);
    expect(prog).not.toBeNull();
    const { data: sched } = await u.client.from("scheduled_workouts").select("id").limit(1).single();

    await s.from("athletes").update({ status: "archived" }).eq("id", id);
    expect(await counts()).toEqual(tables.map(() => 0));
    expect(await own()).toBe(0);
    // Su propia ficha sí la lee: la app la necesita para avisarle que la cuenta está en pausa.
    expect((await u.client.from("athletes").select("status")).data).toEqual([{ status: "archived" }]);
    const month = new Date().toISOString().slice(0, 7) + "-01";
    const lifts = () => u.client.rpc("save_my_lifts", { p_athlete: id, p_month: month, p_items: [{ lift: "sentadilla", weight_kg: 80, reps: 5 }] });
    expect((await lifts()).error?.message).toContain("forbidden");
    expect((await u.client.rpc("start_session", { p_scheduled: sched!.id })).error).not.toBeNull();
    expect((await u.client.rpc("set_athlete_photo", { p_athlete: id, p_path: null })).error?.message).toContain("forbidden");
    expect((await u.client.from("calendar_events").insert({ org_id: coach.orgId, athlete_id: id, kind: "torneo", title: "x", start_date: "2026-12-21", end_date: "2026-12-21", created_by: u.id })).error).not.toBeNull();
    // El entrenador sigue viendo todo.
    expect((await s.from("scheduled_workouts").select("id").eq("athlete_id", id)).data!.length).toBeGreaterThan(0);

    await s.from("athletes").update({ status: "active" }).eq("id", id);
    expect(await counts()).toEqual(before);
    expect((await lifts()).error).toBeNull();
  });

  it("crear un espacio exige que el registro de entrenadores esté abierto", async () => {
    const u = await newUser("sin-permiso");
    const create = () => u.client.rpc("create_organization", { p_name: "Espacio ajeno" });
    await setCoachSignup(false);
    expect((await create()).error?.message).toContain("coach_signup_closed");
    await admin.from("app_secrets").delete().eq("key", "coach_signup"); // sin la clave: cerrado
    expect((await create()).error?.message).toContain("coach_signup_closed");
    expect((await u.client.from("app_secrets").insert({ key: "coach_signup", value: "true" })).error).not.toBeNull();
    await setCoachSignup(true);
    expect((await create()).error).toBeNull();
  });

  it("consultar si un email necesita invitación es solo del servidor", async () => {
    const u = await newUser("curioso");
    expect((await u.client.rpc("join_needs_invitation", { p_code: "AAAAAA", p_email: "x@test.local" })).error).not.toBeNull();
  });
});
