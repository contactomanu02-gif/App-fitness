import { expect, test, type Page } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";
import { addDays, isoDow, todayISO } from "../src/lib/dates";

const PASSWORD = "clave-segura-123";
const SHOTS = process.env.SHOTS_DIR;
const STATIC = "nav.fixed { position: static !important; } header.sticky { position: relative !important; }";

async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/(panel|app)/);
}

test("rutinas express: el alumno hace una, suma en su historial y no cambia el cumplimiento; el entrenador lo ve y arma otra", async ({ page, browser, isMobile }) => {
  test.setTimeout(150_000);
  const today = todayISO();
  const coach = await newCoach("coach-express");
  const email = `express-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: "Tomás", last_name: "Ruiz", email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });
  const { data: exs } = await admin.from("exercises").select("id").is("org_id", null).eq("category", "fuerza").limit(6);
  const { data: w } = await coach.client.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza B" }).select("id").single();
  await coach.client.rpc("save_workout", { p_workout: w!.id, p_data: { name: "Fuerza B", est_duration_min: 60, intensity_pct: 75, items: exs!.map((e) => ({ exercise_id: e.id, sets: "3", reps: "8" })) } });
  await coach.client.rpc("assign_workout", { p_workout: w!.id, p_athletes: [ath!.id], p_start: addDays(today, -21), p_weekdays: [isoDow(today)], p_weeks: 4 });
  await admin.from("scheduled_workouts").update({ status: "done", duration_min: 55, session_rpe: 7 }).eq("athlete_id", ath!.id).lt("date", today);
  await admin.from("calendar_events").insert({ org_id: coach.orgId, athlete_id: ath!.id, kind: "torneo", title: "Abierto del Litoral", importance: 4, start_date: addDays(today, 12), end_date: addDays(today, 13) });
  const plan = async () => (await admin.from("scheduled_workouts").select("date, status, name").eq("athlete_id", ath!.id).order("date")).data;
  const before = await plan();

  // --- El alumno ---
  const ctx = await browser.newContext(isMobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "es-AR" } : { locale: "es-AR" });
  const ap = await ctx.newPage();
  const shot = async (n: string, height = 844) => {
    if (!SHOTS || !isMobile) return;
    await ap.setViewportSize({ width: 390, height });
    await ap.waitForTimeout(900);
    await ap.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true, style: STATIC });
    await ap.setViewportSize({ width: 390, height: 844 });
  };
  await login(ap, email);
  await shot("1-inicio", 1080);
  await ap.getByRole("link", { name: "Rutinas Express: Movilidad" }).click();
  await ap.waitForURL(/\/app\/express#movilidad/);
  await expect(ap.getByRole("heading", { name: "Rutinas Express" })).toBeVisible();
  for (const t of ["Movilidad", "Stretching", "Antes de jugar"]) await expect(ap.getByRole("heading", { name: t, exact: true })).toBeVisible();
  await shot("2-lista", 2250);
  await ap.getByRole("link", { name: /Movilidad de cadera/ }).click();
  await expect(ap.getByRole("heading", { name: "Movilidad de cadera" })).toBeVisible();
  await expect(ap.getByText("Rotación de cadera 90/90").first()).toBeVisible();
  await shot("3-rutina", 1000);
  await ap.getByRole("button", { name: "La hice" }).click();
  await expect(ap.getByRole("status").filter({ hasText: "¡Sumaste un extra!" })).toBeVisible();
  await ap.getByRole("button", { name: "Deshacer" }).click();
  await expect(ap.getByRole("button", { name: "La hice" })).toBeVisible();
  await ap.getByRole("button", { name: "La hice" }).click();
  await expect(ap.getByText("¡Sumaste un extra!")).toBeVisible();
  await shot("4-la-hice");
  await ap.getByRole("link", { name: "Rutinas Express", exact: true }).first().click();
  await expect(ap.getByRole("link", { name: /Hecha hoy.*Movilidad de cadera/ })).toBeVisible();
  await ap.goto("/app/progreso#express");
  await expect(ap.getByTestId("express-historial")).toContainText("Movilidad de cadera");
  await expect(ap.getByTestId("express-historial")).toContainText("1 este mes");
  await shot("5-progreso");
  expect(await plan()).toEqual(before);

  // --- El entrenador ---
  await login(page, coach.email);
  await page.goto("/panel/desafios"); // un enlace viejo lleva al lugar nuevo
  await page.waitForURL(/\/panel\/express/);
  await expect(page.getByRole("link", { name: /Tomás Ruiz.*Última: Movilidad de cadera/ })).toBeVisible();
  if (SHOTS) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/6-panel-${isMobile ? "celular" : "compu"}.png`, fullPage: true, style: STATIC });
  }
  await page.goto(`/panel/alumnos/${ath!.id}/progreso`);
  await expect(page.getByTestId("express-historial")).toContainText("Movilidad de cadera");

  // Sacar una y volver a sumarla desde las sesiones sueltas
  await page.goto("/panel/express");
  const row = page.getByRole("listitem").filter({ hasText: "Stretching completo" });
  await row.getByRole("button", { name: "Quitar" }).click();
  await row.getByRole("button", { name: "Sí, quitar" }).click();
  await expect(page.getByRole("link", { name: /Stretching completo/ })).toHaveCount(0);
  await page.getByLabel("Sesión").selectOption({ label: "Stretching completo" });
  await page.locator("#ex-type2").selectOption("stretching");
  await page.getByRole("button", { name: "Sumar a Express" }).click();
  await expect(page.getByRole("link", { name: /Stretching completo/ })).toBeVisible();

  // Crear una nueva: vacía no se le muestra al alumno
  await page.getByLabel("Nombre").fill("Tobillos en 8 minutos");
  await page.locator("#ex-type").selectOption("movilidad");
  await page.getByRole("button", { name: "Crear y sumar ejercicios" }).click();
  await page.waitForURL(/\/panel\/rutinas\/sesion\//);
  await expect(page.getByText("Rutina Express · Movilidad")).toBeVisible();
  await ap.goto("/app/express");
  await expect(ap.getByRole("link", { name: /Movilidad de cadera/ })).toBeVisible();
  await expect(ap.getByText("Tobillos en 8 minutos")).toHaveCount(0);

  // Las express no se mezclan con las sesiones sueltas
  await page.goto("/panel/rutinas?tab=sesiones");
  await expect(page.getByRole("link", { name: /Fuerza B/ })).toBeVisible();
  await expect(page.getByText("Movilidad de cadera")).toHaveCount(0);
  await ctx.close();
});
