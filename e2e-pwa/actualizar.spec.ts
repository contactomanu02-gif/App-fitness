import { test, expect, type Page } from "@playwright/test";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

// Versión nueva sin cerrar la app (src/components/app-updater.tsx), con el service worker activo,
// en iPhone (WebKit) y Android (Chromium):
// - al volver a la app se recarga sola con la versión nueva, una sola vez;
// - nunca si está escribiendo, si escribió algo sin guardar, en la sesión de entrenamiento o sin conexión;
//   en esos casos la versión nueva entra en el próximo cambio de pantalla, sin perder nada.
//
// Para simular «se publicó una versión nueva» se cambia public/version.json en el servidor local de
// prueba (wrangler dev). Contra la app publicada no se puede: estas pruebas solo corren en local.
const FILE = ".open-next/assets/version.json";
const LOCAL = /localhost|127\.0\.0\.1/.test(process.env.BASE_URL ?? "http://localhost:8787") && existsSync(FILE);
test.skip(!LOCAL, "solo contra el servidor local de prueba");

const PASSWORD = "clave-segura-123";
let original = "";
test.beforeAll(() => {
  original = readFileSync(FILE, "utf8");
});
test.afterEach(() => {
  writeFileSync(FILE, original);
});

async function publishNewVersion(page: Page, v = `nueva-${Math.random().toString(36).slice(2, 8)}`) {
  writeFileSync(FILE, JSON.stringify({ version: v }));
  // Esperar a que el servidor de prueba entregue el archivo nuevo
  await expect
    .poll(async () => (await (await page.request.get(`/version.json?x=${Date.now()}`)).json()).version, { timeout: 20_000 })
    .toBe(v);
  return v;
}

async function installApp(page: Page, path: string) {
  await page.goto(path);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  for (let i = 0; i < 5; i++) {
    if (await page.evaluate(() => !!navigator.serviceWorker.controller)) break;
    await page.reload();
  }
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

/** Marca la página abierta: si la app se recarga, la marca desaparece. */
async function mark(page: Page) {
  await page.evaluate(() => ((window as unknown as { __misma: boolean }).__misma = true));
}
const sameDocument = (page: Page) => page.evaluate(() => (window as unknown as { __misma?: boolean }).__misma === true).catch(() => false);

/** Como usar otra app (o bloquear el celular) y volver a la app. */
async function leaveAndComeBack(page: Page) {
  await page.evaluate(() => {
    const set = (v: string) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => v === "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    set("hidden");
    set("visible");
  });
}

/** Le da tiempo a la app a consultar la versión (y a recargar si corresponde). */
const settle = (page: Page) => page.waitForTimeout(2500);

test("al volver a la app con una versión nueva publicada, se recarga sola una vez (y no si no hay nada nuevo)", async ({ page }) => {
  await installApp(page, "/ingresar");
  await page.waitForTimeout(5000); // pasa la primera consulta (misma versión): nada cambia
  await mark(page);
  await leaveAndComeBack(page);
  await settle(page);
  expect(await sameDocument(page), "sin versión nueva no recarga").toBe(true);

  await publishNewVersion(page);
  await leaveAndComeBack(page);
  await expect.poll(() => sameDocument(page), { timeout: 15_000 }).toBe(false);
  await expect(page.getByLabel("Email")).toBeVisible();
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller), "service worker sigue activo").toBe(true);

  // La versión que llega sigue siendo «distinta» (en la prueba el código no cambió): no puede quedar recargando.
  await mark(page);
  for (let i = 0; i < 3; i++) {
    await leaveAndComeBack(page);
    await settle(page);
  }
  expect(await sameDocument(page), "no recarga una y otra vez").toBe(true);
});

test("escribiendo o con algo escrito sin guardar: no recarga, no se pierde nada y la versión nueva entra al cambiar de pantalla", async ({ page }) => {
  await installApp(page, "/ingresar");
  await page.waitForTimeout(5000);
  await publishNewVersion(page);

  // Con el teclado abierto (campo en uso)
  await mark(page);
  await page.getByLabel("Email").click();
  await leaveAndComeBack(page);
  await settle(page);
  expect(await sameDocument(page), "campo en uso: no recarga").toBe(true);

  // Escribió algo y cerró el teclado
  await page.getByLabel("Email").fill("ana@ejemplo.com");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await leaveAndComeBack(page);
  await settle(page);
  expect(await sameDocument(page), "algo escrito: no recarga").toBe(true);
  await expect(page.getByLabel("Email")).toHaveValue("ana@ejemplo.com");

  // Al ir a otra pantalla, se abre ya con la versión nueva (carga completa, no el cambio rápido)
  const link = page.locator('a[href^="/"]:visible').filter({ hasNotText: /^$/ }).first();
  await expect(link).toBeVisible();
  const href = await link.getAttribute("href");
  await link.click();
  await page.waitForURL((u) => u.pathname === new URL(href!, "http://x").pathname);
  await expect.poll(() => sameDocument(page)).toBe(false);
});

test("sin conexión: al volver a la app no recarga ni muestra errores", async ({ page, context }, info) => {
  test.skip(info.project.name === "iphone", "WebKit de Playwright no corta la red del service worker");
  await installApp(page, "/ingresar");
  await page.waitForTimeout(5000);
  await publishNewVersion(page);
  await mark(page);
  await context.setOffline(true);
  await leaveAndComeBack(page);
  await settle(page);
  expect(await sameDocument(page)).toBe(true);
  await expect(page.getByLabel("Email")).toBeVisible();
  await context.setOffline(false);
});

test("con sesión: el alumno en plena sesión de entrenamiento no se interrumpe; en el inicio sí se actualiza", async ({ page }) => {
  // Usa la base local de pruebas (como las demás pruebas «con sesión»).
  const { admin, anon, newCoach } = await import("../tests/db/helpers");
  const { todayISO } = await import("../src/lib/dates");
  const coach = await newCoach("coach-version");
  const email = `version-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: "Ana", last_name: "Sosa", email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });
  const { data: exs } = await admin.from("exercises").select("id").is("org_id", null).eq("category", "fuerza").limit(4);
  const { data: w } = await coach.client.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza A" }).select("id").single();
  await coach.client.rpc("save_workout", {
    p_workout: w!.id,
    p_data: { name: "Fuerza A", est_duration_min: 60, intensity_pct: 75, items: exs!.map((e) => ({ exercise_id: e.id, sets: "3", reps: "8" })) },
  });
  const today = todayISO();
  const dow = ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const { error } = await coach.client.rpc("assign_workout", { p_workout: w!.id, p_athletes: [ath!.id], p_start: today, p_weekdays: [dow], p_weeks: 1 });
  expect(error).toBeNull();
  const { data: sw } = await admin.from("scheduled_workouts").select("id").eq("athlete_id", ath!.id).eq("date", today).single();

  await installApp(page, "/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/app/);

  // En plena sesión, con kilos anotados: se va a WhatsApp y vuelve.
  await page.goto(`/app/sesion/${sw!.id}`);
  const kg = page.getByTestId("kg-box").first().locator("input");
  await kg.fill("42,5");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForTimeout(5000);
  await publishNewVersion(page);
  await mark(page);
  await leaveAndComeBack(page);
  await settle(page);
  expect(await sameDocument(page), "en la sesión no recarga").toBe(true);
  await expect(kg).toHaveValue("42,5");

  // Va al inicio (versión nueva) y vuelve a la sesión: los kilos siguen anotados.
  await page.goto("/app");
  await page.goto(`/app/sesion/${sw!.id}`);
  await expect(page.getByTestId("kg-box").first().locator("input")).toHaveValue("42,5");

  // En el inicio, sin nada escrito: al volver a la app se actualiza sola.
  await page.goto("/app");
  await page.waitForTimeout(5000);
  await publishNewVersion(page);
  await mark(page);
  await leaveAndComeBack(page);
  await expect.poll(() => sameDocument(page), { timeout: 15_000 }).toBe(false);
  await expect(page).toHaveURL(/\/app$/);
});
