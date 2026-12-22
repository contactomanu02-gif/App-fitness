import { test, expect, type Page } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";

const PASSWORD = "clave-segura-123";

async function login(page: Page, email: string, to: RegExp) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(to);
}

/** Nombre, ícono y manifiesto que toma el celular al «Agregar a inicio» desde esta pantalla. */
async function installInfo(page: Page) {
  const attr = async (sel: string, name: string) => {
    await expect(page.locator(sel), sel).toHaveCount(1);
    return page.locator(sel).getAttribute(name);
  };
  return {
    title: await attr('meta[name="apple-mobile-web-app-title"]', "content"),
    icon: await attr('link[rel="apple-touch-icon"]', "href"),
    manifest: await attr('link[rel="manifest"]', "href"),
  };
}

const ATHLETE = { title: "Fitness Approach", icon: "/icons/apple-touch-icon.png", manifest: "/manifest.webmanifest" };
const COACH = { title: "FA Profesor", icon: "/icons/profesor-180.png", manifest: "/manifest-profesor.webmanifest" };

test("el panel del entrenador se instala con su propio ícono y el alumno conserva el suyo", async ({ page, browser }) => {
  const coach = await newCoach("coach-icono");
  const email = `icono-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: "Ana", last_name: "Pérez", email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });

  await login(page, coach.email, /\/panel/);
  for (const path of ["/panel", "/panel/alumnos"]) {
    await page.goto(path);
    expect(await installInfo(page), path).toEqual(COACH);
  }
  // Los archivos existen y el manifiesto abre directo el panel
  const manifest = await (await page.request.get(COACH.manifest)).json();
  expect(manifest).toMatchObject({ short_name: "FA Profesor", start_url: "/panel" });
  for (const src of [COACH.icon, ...manifest.icons.map((i: { src: string }) => i.src)]) {
    expect((await page.request.get(src, { maxRedirects: 0 })).status(), src).toBe(200);
  }

  const ctx = await browser.newContext({ ...test.info().project.use });
  const student = await ctx.newPage();
  await login(student, email, /\/app/);
  await student.goto("/app");
  expect(await installInfo(student)).toEqual(ATHLETE);
  await expect(student.getByText("Profesor", { exact: true }).filter({ visible: true })).toHaveCount(0);
  await ctx.close();
});
