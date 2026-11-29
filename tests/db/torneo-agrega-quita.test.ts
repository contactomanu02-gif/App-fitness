import { describe, it, expect, beforeAll } from "vitest";
import { admin, newCoach } from "./helpers";

type Coach = Awaited<ReturnType<typeof newCoach>>;
const inDays = (n: number) => {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" }));
  now.setDate(now.getDate() + n);
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
const dow = (d: string) => ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

// Al reestructurar por un torneo la app agrega sesiones «Durante el torneo» y quita (recuperables) las que pisan.
describe("torneo: agregar y quitar sesiones", () => {
  let a: Coach;
  let b: Coach;
  let ath: string;
  let event: string;
  let tpl: string;
  let plan: string;

  const rows = async () =>
    (await admin.from("scheduled_workouts").select("id, date, auto_event, workout_id").eq("athlete_id", ath).order("date")).data!;

  beforeAll(async () => {
    a = await newCoach("aq-a");
    b = await newCoach("aq-b");
    const { data: at } = await a.client.from("athletes").insert({ org_id: a.orgId, first_name: "Alumno" }).select("id").single();
    ath = at!.id;
    const { data: ex } = await a.client.from("exercises").select("id").is("org_id", null).limit(1);
    for (const n of ["durante", "plan"]) {
      const { data: w } = await a.client.from("workouts").insert({ org_id: a.orgId, name: n }).select("id").single();
      await a.client.rpc("save_workout", { p_workout: w!.id, p_data: { name: n, items: [{ exercise_id: ex![0].id }] } });
      if (n === "durante") tpl = w!.id;
      else plan = w!.id;
    }
    const { data: ev } = await a.client
      .from("calendar_events")
      .insert({ org_id: a.orgId, athlete_id: ath, kind: "torneo", title: "Abierto", start_date: inDays(5), end_date: inDays(6), importance: 4 })
      .select("id")
      .single();
    event = ev!.id;
    await a.client.rpc("assign_workout", { p_workout: plan, p_athletes: [ath], p_start: inDays(5), p_weekdays: [dow(inDays(5))], p_weeks: 1 });
  });

  it("otro entrenador no puede agregar ni quitar", async () => {
    const days = [{ date: inDays(5), event }];
    expect((await b.client.rpc("sync_tournament_sessions", { p_athlete: ath, p_template: tpl, p_days: days })).error).not.toBeNull();
    const id = (await rows())[0].id;
    expect((await b.client.rpc("remove_sessions", { p_athlete: ath, p_ids: [id] })).error).not.toBeNull();
  });

  it("agrega una sesión por día de torneo, sin duplicar", async () => {
    const days = [{ date: inDays(5), event }, { date: inDays(6), event }];
    const { data: n, error } = await a.client.rpc("sync_tournament_sessions", { p_athlete: ath, p_template: tpl, p_days: days });
    expect(error).toBeNull();
    expect(n).toBe(2);
    expect((await a.client.rpc("sync_tournament_sessions", { p_athlete: ath, p_template: tpl, p_days: days })).data).toBe(0);
    const auto = (await rows()).filter((r) => r.auto_event);
    expect(auto.map((r) => r.date)).toEqual([inDays(5), inDays(6)]);
    // Es una copia para el alumno, no la plantilla de la biblioteca.
    expect(auto.every((r) => r.workout_id !== tpl)).toBe(true);
    // No se mueven ni se reemplazan.
    expect((await a.client.rpc("is_kit_workout", { p_workout: auto[0].workout_id })).data).toBe(true);
  });

  it("quita la sesión que pisa el torneo y «Volver a la original» la devuelve y borra lo agregado", async () => {
    const own = (await rows()).find((r) => !r.auto_event)!;
    const { data: n, error } = await a.client.rpc("remove_sessions", { p_athlete: ath, p_ids: [own.id], p_event: event });
    expect(error).toBeNull();
    expect(n).toBe(1);
    expect((await rows()).filter((r) => !r.auto_event)).toEqual([]);
    // La sesión sigue guardada
    expect((await admin.from("workouts").select("id").eq("id", own.workout_id)).data).toHaveLength(1);
    // Lo agregado no se puede quitar como si fuera de la planificación
    const auto = (await rows()).filter((r) => r.auto_event);
    expect((await a.client.rpc("remove_sessions", { p_athlete: ath, p_ids: [auto[0].id] })).data).toBe(0);
    expect((await a.client.rpc("plan_changes", { p_athlete: ath })).data).toBe(3);

    expect((await a.client.rpc("restore_plan", { p_athlete: ath })).error).toBeNull();
    const after = await rows();
    expect(after.map((r) => [r.date, r.workout_id, r.auto_event])).toEqual([[inDays(5), own.workout_id, null]]);
    expect((await a.client.rpc("plan_changes", { p_athlete: ath })).data).toBe(0);
  });

  it("si el torneo se borra, lo agregado se saca y lo quitado vuelve", async () => {
    await a.client.rpc("sync_tournament_sessions", { p_athlete: ath, p_template: tpl, p_days: [{ date: inDays(5), event }] });
    const own = (await rows()).find((r) => !r.auto_event)!;
    await a.client.rpc("remove_sessions", { p_athlete: ath, p_ids: [own.id], p_event: event });
    const { data: gone } = await a.client.from("plan_removed").select("id").eq("athlete_id", ath);
    expect(gone).toHaveLength(1);
    // Otro entrenador no ve lo quitado
    expect((await b.client.from("plan_removed").select("id").eq("athlete_id", ath)).data).toEqual([]);
    expect((await a.client.rpc("sync_tournament_sessions", { p_athlete: ath, p_template: null as unknown as string, p_days: [] })).error).toBeNull();
    expect((await a.client.rpc("return_removed", { p_athlete: ath, p_ids: gone!.map((g) => g.id) })).data).toBe(1);
    expect((await rows()).map((r) => [r.date, r.auto_event])).toEqual([[inDays(5), null]]);
  });

  it("no agrega en días pasados ni para eventos que no son torneos de ese alumno", async () => {
    const { data: n } = await a.client.rpc("sync_tournament_sessions", {
      p_athlete: ath,
      p_template: tpl,
      p_days: [{ date: inDays(-1), event }, { date: inDays(5), event: "00000000-0000-0000-0000-000000000000" }],
    });
    expect(n).toBe(0);
  });

  it("el día que juega va una sola rutina: si el modo torneo puso la activación, «Durante el torneo» no va", async () => {
    await a.client.rpc("sync_tournament_sessions", { p_athlete: ath, p_template: tpl, p_days: [{ date: inDays(5), event }, { date: inDays(6), event }] });
    expect((await rows()).filter((r) => r.auto_event)).toHaveLength(2);
    // Aprobar el modo torneo con activación cada día reemplaza las «Durante el torneo»
    const { error } = await a.client.rpc("approve_competition_kit", { p_event: event, p_pre_days: null as unknown as number, p_pre: null as unknown as string, p_day: tpl, p_post: null as unknown as string, p_tips: [] });
    expect(error).toBeNull();
    const day = (await rows()).filter((r) => r.date === inDays(5) || r.date === inDays(6));
    expect(day.filter((r) => r.auto_event)).toEqual([]);
    // Y no se vuelven a agregar mientras esté la activación
    expect((await a.client.rpc("sync_tournament_sessions", { p_athlete: ath, p_template: tpl, p_days: [{ date: inDays(5), event }, { date: inDays(6), event }] })).data).toBe(0);
    // Sin el modo torneo, vuelven
    await a.client.rpc("remove_competition_kit", { p_event: event });
    expect((await a.client.rpc("sync_tournament_sessions", { p_athlete: ath, p_template: tpl, p_days: [{ date: inDays(5), event }, { date: inDays(6), event }] })).data).toBe(2);
  });
});
