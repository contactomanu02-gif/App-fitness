import { test, expect, type Page } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";

const PASSWORD = "clave-segura-123";

// Falla de iPhone (iOS 26): los elementos "fijos" sobre la ventana (position: fixed) quedaban
// flotando a mitad de pantalla. La barra de abajo ahora va pegada al final del contenido
// (position: sticky, como el encabezado, que nunca falló). Se comprueba que queda siempre
// en el borde de abajo: arriba de todo, a mitad de página, al final y en páginas cortas.
async function navAtBottom(page: Page) {
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav).toBeVisible();
  expect(await nav.evaluate((el) => getComputedStyle(el).position)).toBe("sticky");
  const vh = page.viewportSize()!.height;
  for (const where of ["arriba", "medio", "abajo"] as const) {
    await page.evaluate((w) => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, w === "arriba" ? 0 : w === "medio" ? max / 2 : max);
    }, where);
    await expect.poll(async () => Math.round((await nav.boundingBox())!.y + (await nav.boundingBox())!.height), { message: where }).toBe(vh);
  }
}

test("la barra de abajo queda siempre pegada al borde de la pantalla (alumno y entrenador)", async ({ browser, isMobile }) => {
  test.skip(!isMobile, "solo celular");
  test.setTimeout(90_000);
  const coach = await newCoach("coach-barra");
  const email = `barra-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: "Lola", last_name: "Paz", email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "es-AR" });
  const page = await ctx.newPage();
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/app/);

  for (const path of ["/app", "/app/progreso", "/app/perfil"]) {
    await page.goto(path);
    await navAtBottom(page);
  }
  // Con un campo enfocado y después de soltarlo, la barra vuelve a su lugar
  await page.goto("/app/progreso");
  const input = page.locator("input").first();
  if (await input.count()) {
    await input.focus();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await navAtBottom(page);
  }
  await ctx.close();

  // Panel del entrenador (donde Manu lo vio: Alumnos)
  const cctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "es-AR" });
  const cp = await cctx.newPage();
  await cp.goto("/ingresar");
  await cp.getByLabel("Email").fill(coach.email);
  await cp.getByLabel("Contraseña").fill(PASSWORD);
  await cp.getByRole("button", { name: "Ingresar" }).click();
  await cp.waitForURL(/\/panel/);
  for (const path of ["/panel", "/panel/alumnos", "/panel/ejercicios"]) {
    await cp.goto(path);
    await navAtBottom(cp);
  }
  await cctx.close();
});
