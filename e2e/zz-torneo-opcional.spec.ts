// Capturas para Manu: semana de torneo con sesiones sin registrar (no van en rojo) contra una semana normal.
import { test, expect } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";
import { addDays, isoDow, mondayOf, todayISO } from "../src/lib/dates";
const PASSWORD = "clave-segura-123";
const OUT = process.env.SHOTS_DIR ?? "/tmp/shots";

test("semana de torneo opcional", async ({ browser, isMobile }) => {
  test.skip(!isMobile || !process.env.SHOTS_DIR);
  test.setTimeout(300_000);
  const today = todayISO();
  const monday = mondayOf(today);
  const coach = await newCoach("Manu");
  const { data: ex } = await admin.from("exercises").select("id").is("org_id", null).limit(3);
  const { data: w } = await coach.client.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza B" }).select("id").single();
  await coach.client.rpc("save_workout", { p_workout: w!.id, p_data: { name: "Fuerza B", est_duration_min: 60, intensity_pct: 80, items: ex!.map((e) => ({ exercise_id: e.id, group_label: "A", sets: "3", reps: "8" })) } });
  const people = [["Tomás", "Ríos"], ["Juan", "Pérez"]];
  const athletes: { id: string; email: string }[] = [];
  for (const [i, [fn, ln]] of people.entries()) {
    const email = `demo-${i}-${Math.random().toString(36).slice(2, 6)}@test.local`;
    const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: fn, last_name: ln, email }).select("id").single();
    const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
    await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
    const st = anon();
    await st.auth.signInWithPassword({ email, password: PASSWORD });
    await st.rpc("accept_invitation", { p_token: token });
    const days = [...new Set([1, 3, 5, isoDow(today)])];
    await coach.client.rpc("assign_workout", { p_workout: w!.id, p_athletes: [ath!.id], p_start: addDays(monday, -21), p_weekdays: days, p_weeks: 5 });
    // Semanas anteriores: todo hecho. Esta semana: el lunes hecho, el miércoles sin registrar y el viernes «no pude».
    await admin.from("scheduled_workouts").update({ status: "done", duration_min: 55, session_rpe: 7, completed_at: new Date().toISOString() }).eq("athlete_id", ath!.id).lt("date", addDays(monday, 1));
    await admin.from("scheduled_workouts").update({ status: "skipped", comment: "Viaje al torneo" }).eq("athlete_id", ath!.id).eq("date", addDays(monday, 4));
    // Tomás juega un torneo esta semana; Juan no.
    if (i === 0)
      await admin.from("calendar_events").insert({ org_id: coach.orgId, athlete_id: ath!.id, kind: "torneo", title: "Abierto del Litoral", location: "Rosario", importance: 4, start_date: addDays(monday, 4), end_date: addDays(monday, 5) });
    athletes.push({ id: ath!.id, email });
  }
  const style = "nav.fixed { position: static !important; } header.sticky { position: relative !important; }";
  const shoot = async (email: string, shots: [string, string][]) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "es-AR" });
    await ctx.addInitScript(() => sessionStorage.setItem("fa-splash", "1"));
    const p = await ctx.newPage();
    await p.goto("/ingresar");
    await p.getByLabel("Email").fill(email);
    await p.getByLabel("Contraseña").fill(PASSWORD);
    await p.getByRole("button", { name: "Ingresar" }).click();
    await p.waitForURL(/\/(app|panel)/);
    for (const [name, path] of shots) {
      await p.goto(path);
      await p.waitForLoadState("networkidle");
      await p.waitForTimeout(600);
      await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true, style });
    }
    await ctx.close();
  };
  const [t, j] = athletes;
  await shoot(t.email, [["alumno-inicio", "/app"], ["alumno-calendario", "/app/calendario"]]);
  await shoot(coach.email, [
    ["panel", "/panel"],
    ["ficha-torneo", `/panel/alumnos/${t.id}`],
    ["seguimiento-torneo", `/panel/alumnos/${t.id}/seguimiento`],
    ["seguimiento-normal", `/panel/alumnos/${j.id}/seguimiento`],
    ["calendario-entrenador", "/panel/calendario"],
    ["informe-torneo", `/panel/alumnos/${t.id}/informe`],
  ]);
  expect(1).toBe(1);
});
