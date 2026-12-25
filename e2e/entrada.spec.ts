import { test, expect, type Page } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";

// 25/12: abrir la app con la sesión iniciada va directo al inicio de cada uno (sin armar la portada),
// y las pantallas de ingreso son fijas. Nada de eso puede mostrarle a uno lo de otro.
const PASSWORD = "clave-segura-123";

async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
}

async function newAthlete(coach: Awaited<ReturnType<typeof newCoach>>, user?: { email: string; client: ReturnType<typeof anon> }) {
  const email = user?.email ?? `entrada-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: "Juan", last_name: "Pérez", email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  let client = user?.client;
  if (!client) {
    await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
    client = anon();
    await client.auth.signInWithPassword({ email, password: PASSWORD });
  }
  const { error } = await client.rpc("accept_invitation", { p_token: token });
  if (error) throw error;
  return email;
}

test("abrir la app lleva a cada uno a su inicio, también al cambiar de cuenta en el mismo celular", async ({ page }) => {
  const coach = await newCoach("coach-entrada");
  const athlete = await newAthlete(coach);

  await login(page, athlete);
  await page.waitForURL(/\/app$/);
  for (let i = 0; i < 2; i++) {
    // la segunda vez usa el inicio guardado en el celular
    await page.goto("/");
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByText("Juan").first()).toBeVisible();
  }

  // Cierra sesión: la portada, no el inicio de antes
  await page.context().request.post("/auth/salir");
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: /Soy alumno/ })).toBeVisible();

  // Entra el entrenador en el mismo celular (quedó guardado el inicio del alumno)
  await login(page, coach.email);
  await page.waitForURL(/\/panel$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/panel$/);
});

test("un entrenador que también es alumno abre siempre en su panel", async ({ page }) => {
  const coach = await newCoach("coach-doble");
  const other = await newCoach("coach-otro");
  await newAthlete(other, coach);
  await login(page, coach.email);
  await page.waitForURL(/\/panel$/);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/panel$/);
});

test("ingresar: textos según el rol, error sin perder el email y vuelta a la pantalla pedida", async ({ page }) => {
  const coach = await newCoach("coach-ingresar");
  await page.goto("/acceso/alumno");
  await page.getByRole("link", { name: /Iniciar sesión/ }).click();
  await expect(page).toHaveURL(/\/ingresar\?rol=alumno$/);
  await expect(page.getByText("¿Sos alumno y es tu primera vez?")).toBeVisible();
  await expect(page.getByText("¿Sos entrenador y no tenés cuenta?")).toHaveCount(0);
  await page.goto("/ingresar?rol=entrenador");
  await expect(page.getByText("¿Sos alumno y es tu primera vez?")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Volver" })).toHaveAttribute("href", "/acceso/entrenador");

  await page.getByLabel("Email").fill(coach.email);
  await page.getByLabel("Contraseña").fill("mala-clave-1");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByText("Email o contraseña incorrectos.")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(coach.email);

  await page.goto("/panel/alumnos");
  await expect(page).toHaveURL(/\/ingresar\?next=/);
  await page.getByLabel("Email").fill(coach.email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/panel\/alumnos$/);
});
