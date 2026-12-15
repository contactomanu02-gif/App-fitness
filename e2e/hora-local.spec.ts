import { test, expect } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";
import { isoDow, todayISO } from "../src/lib/dates";

const PASSWORD = "clave-segura-123";

/** Alumno con una sesión el día dado (y otra la semana siguiente). */
async function athleteOn(day: string, name: string) {
  const coach = await newCoach("coach-hora");
  const email = `hora-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: name, last_name: "Calderón", email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });
  const { data: exs } = await admin.from("exercises").select("id").is("org_id", null).eq("category", "fuerza").limit(4);
  const { data: w } = await coach.client.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza Lejos" }).select("id").single();
  await coach.client.rpc("save_workout", { p_workout: w!.id, p_data: { name: "Fuerza Lejos", items: exs!.map((e) => ({ exercise_id: e.id, sets: "3", reps: "8" })) } });
  const { error } = await coach.client.rpc("assign_workout", { p_workout: w!.id, p_athletes: [ath!.id], p_start: day, p_weekdays: [isoDow(day)], p_weeks: 2 });
  expect(error).toBeNull();
  return { id: ath!.id, email };
}

// Un alumno que vive en otro país ve «hoy» en SU hora: la app toma la zona del celular y la guarda.
// Kiritimati (UTC+14) va casi todo el día un día adelante de Argentina, así que la prueba lo nota siempre que difieren.
for (const tz of ["Pacific/Kiritimati", "America/Guatemala"]) {
  test(`alumno en ${tz}: la sesión de su día aparece como «Hoy»`, async ({ browser, isMobile }) => {
    test.skip(isMobile, "Se prueba una vez (escritorio)");
    test.setTimeout(90_000);
    const local = todayISO(undefined, tz);
    const a = await athleteOn(local, "Matías");
    const ctx = await browser.newContext({ locale: "es-AR", timezoneId: tz });
    const ap = await ctx.newPage();
    await ap.goto("/ingresar");
    await ap.getByLabel("Email").fill(a.email);
    await ap.getByLabel("Contraseña").fill(PASSWORD);
    await ap.getByRole("button", { name: "Ingresar" }).click();
    await ap.waitForURL(/\/app/);
    // La zona del celular queda guardada en la ficha.
    await expect.poll(async () => (await admin.from("athletes").select("timezone").eq("id", a.id).single()).data?.timezone).toBe(tz);
    await expect(ap.getByTestId("entrenamiento-hoy")).toContainText("Fuerza Lejos");
    // Ni el día de hoy ni nada de la semana figura como «sin marcar».
    await expect(ap.getByText("¿La hiciste?")).toHaveCount(0);
    // La sesión abre como «Hoy».
    await ap.getByTestId("entrenamiento-hoy").click();
    await ap.waitForURL(/\/app\/sesion\//);
    await expect(ap.getByText("Hoy", { exact: true }).first()).toBeVisible();
    await ctx.close();
  });
}

test("alumno en Argentina: sigue todo igual (la zona no cambia)", async ({ browser, isMobile }) => {
  test.skip(isMobile, "Se prueba una vez (escritorio)");
  const today = todayISO();
  const a = await athleteOn(today, "Juana");
  const ctx = await browser.newContext({ locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" });
  const ap = await ctx.newPage();
  await ap.goto("/ingresar");
  await ap.getByLabel("Email").fill(a.email);
  await ap.getByLabel("Contraseña").fill(PASSWORD);
  await ap.getByRole("button", { name: "Ingresar" }).click();
  await ap.waitForURL(/\/app/);
  await expect(ap.getByTestId("entrenamiento-hoy")).toContainText("Fuerza Lejos");
  const { data } = await admin.from("athletes").select("timezone").eq("id", a.id).single();
  expect(data!.timezone).toBe("America/Argentina/Buenos_Aires");
  await ctx.close();
});
