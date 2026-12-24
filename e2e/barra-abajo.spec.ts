import { test, expect, type Page } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";

const PASSWORD = "clave-segura-123";

// Falla de iPhone (iOS 26): lo «fixed» y también lo «sticky» de una página que se desplaza quedaba
// flotando a mitad de pantalla. Ahora la página no se desplaza: encabezado y barra son filas quietas y
// solo se mueve la zona del medio (.shell-scroll). Se comprueba en cada pantalla.
async function navAtBottom(page: Page) {
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav).toBeVisible();
  for (const where of [0, 0.5, 1]) {
    const m = await page.evaluate((w) => {
      const area = document.querySelector<HTMLElement>(".shell-scroll")!;
      area.scrollTop = (area.scrollHeight - area.clientHeight) * w;
      window.scrollTo(0, 5000); // la página en sí no se puede mover
      const r = (el: Element) => el.getBoundingClientRect();
      const bar = document.querySelector("nav[aria-label='Navegación principal']")!;
      const top = document.querySelector(".shell-main > header")!;
      return {
        pagina: window.scrollY,
        encabezado: Math.round(r(top).top),
        barraAbajo: Math.round(r(bar).bottom - window.innerHeight),
        // el contenido termina donde empieza la barra: nunca hay nada por debajo
        hueco: Math.round(r(bar).top - r(area).bottom),
        posicion: [getComputedStyle(bar).position, getComputedStyle(top).position],
      };
    }, where);
    expect(m, `${page.url()} a ${where * 100}%`).toEqual({ pagina: 0, encabezado: 0, barraAbajo: 0, hueco: 0, posicion: ["relative", "relative"] });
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

  // App instalada en un iPhone con barra de la hora (62 pt) e indicador de inicio (34 pt): la página
  // mide la pantalla entera, ni menos (franja vacía abajo) ni más (barra cortada)
  const cdp = await cctx.newCDPSession(cp);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 62, bottom: 34 } });
  await cp.goto("/panel/alumnos");
  // Playwright no puede simular «app instalada»: se activan a mano esas mismas reglas de estilo
  const rules = await cp.evaluate(() => {
    let n = 0;
    for (const sheet of Array.from(document.styleSheets))
      for (const r of Array.from(sheet.cssRules))
        if (r instanceof CSSMediaRule && /max-width.*standalone/.test(r.media.mediaText)) {
          r.media.mediaText = "screen";
          n++;
        }
    return n;
  });
  expect(rules).toBe(1);
  expect(await cp.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBe(0);
  await navAtBottom(cp);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });

  // Pantalla nueva arranca arriba; «atrás» y recargar vuelven a donde se estaba
  const area = cp.locator(".shell-scroll");
  const y = () => area.evaluate((el) => Math.round(el.scrollTop));
  await cp.goto("/panel/ejercicios");
  await area.evaluate((el) => el.scrollTo(0, 700));
  await expect.poll(y).toBe(700);
  await cp.getByRole("link", { name: "Rutinas" }).click();
  await cp.waitForURL(/\/panel\/rutinas/);
  await expect.poll(y).toBe(0);
  await cp.goBack();
  await cp.waitForURL(/\/panel\/ejercicios/);
  await expect.poll(y).toBe(700);
  await cp.reload();
  await expect.poll(y).toBe(700);
  // Tocar la sección en la que ya estás sube al principio
  await cp.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Ejercicios" }).click();
  await expect.poll(y).toBe(0);
  await cctx.close();
});
