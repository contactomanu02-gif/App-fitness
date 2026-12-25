import { test, expect, type Page } from "@playwright/test";
import { admin, newCoach, newUser } from "../tests/db/helpers";

const PASSWORD = "clave-segura-123";
const rnd = () => Math.random().toString(36).slice(2, 8);

async function signIn(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
}

test("un alumno archivado ve que su cuenta está en pausa y al reactivarlo vuelve a entrar", async ({ page, browser }) => {
  const coach = await newCoach("coach-pausa");
  const u = await newUser("lola");
  const { data: a } = await admin.from("athletes").insert({ org_id: coach.orgId, first_name: "Lola", email: u.email, user_id: u.id }).select("id").single();
  await admin.from("memberships").insert({ org_id: coach.orgId, user_id: u.id, role: "athlete" });
  await signIn(page, u.email);
  await expect(page).toHaveURL(/\/app$/);

  const ctx = await browser.newContext();
  const cp = await ctx.newPage();
  await signIn(cp, coach.email);
  await expect(cp).toHaveURL(/\/panel/);
  await cp.goto(`/panel/alumnos/${a!.id}`);
  await cp.getByRole("button", { name: "Archivar alumno" }).click();
  await expect(cp.getByText("no puede entrar a la app hasta que lo reactives")).toBeVisible();
  await cp.getByRole("button", { name: "Archivar", exact: true }).click();
  await expect(cp.getByText("Archivado", { exact: true })).toBeVisible();

  for (const path of ["/app", "/", "/app/calendario", "/panel"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/pausada$/);
  }
  await expect(page.getByRole("heading", { name: "Tu cuenta está en pausa" })).toBeVisible();

  await cp.getByRole("button", { name: "Reactivar alumno" }).click();
  await cp.getByRole("button", { name: "Reactivar", exact: true }).click();
  await expect(cp.getByRole("button", { name: "Archivar alumno" })).toBeVisible();
  await page.goto("/pausada");
  await expect(page).toHaveURL(/\/app$/);
  await admin.from("athletes").update({ status: "archived" }).eq("id", a!.id);
  await page.goto("/app");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/ingresar/);
  await ctx.close();
});

test("con el enlace general, un email ya cargado por el entrenador pide la invitación personal", async ({ page }) => {
  const coach = await newCoach("coach-precarga");
  const { data: org } = await admin.from("organizations").select("join_code").eq("id", coach.orgId).single();
  const email = `previo-${rnd()}@test.local`;
  await admin.from("athletes").insert({ org_id: coach.orgId, first_name: "Previo", email });
  await page.goto(`/unirme/${org!.join_code}`);
  await page.getByLabel("Nombre", { exact: true }).fill("Previo");
  await page.getByLabel("Apellido").fill("Ruiz");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Repetí la contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Seguir" }).click();
  await expect(page.getByText("Pedile que te mande por WhatsApp tu enlace personal")).toBeVisible();
  // No quedó ninguna cuenta creada con ese email.
  expect((await admin.rpc("email_has_account", { p_email: email })).data).toBe(false);
});

test("las páginas y los archivos llevan las protecciones del navegador", async ({ request }) => {
  for (const path of ["/ingresar", "/manifest.webmanifest"]) {
    const h = (await request.get(path)).headers();
    expect(h["x-frame-options"], path).toBe("DENY");
    expect(h["x-content-type-options"], path).toBe("nosniff");
    expect(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(h["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
  }
});
