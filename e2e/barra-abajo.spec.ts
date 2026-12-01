import { test, expect } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";

const PASSWORD = "clave-segura-123";

// Falla de iPhone (iOS 26): al cerrarse el teclado la pantalla queda corrida y la barra de abajo
// flota a mitad de pantalla. Se simula esa pantalla corrida y se comprueba que la barra y el
// encabezado se acomodan solos al borde real, y que sin falla quedan exactamente igual que siempre.
test("barra de abajo y encabezado siguen el borde real de la pantalla si iOS la deja corrida", async ({ browser, isMobile }) => {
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
  // Pantalla visible controlable desde la prueba (como la que informa Safari)
  await ctx.addInitScript(() => {
    const w = window as unknown as { __shift: number; __short: number; visualViewport: unknown };
    w.__shift = 0;
    w.__short = 0;
    const fake = Object.assign(new EventTarget(), {});
    Object.defineProperties(fake, {
      offsetTop: { get: () => w.__shift },
      offsetLeft: { get: () => 0 },
      height: { get: () => window.innerHeight - w.__short },
      width: { get: () => window.innerWidth },
      scale: { get: () => 1 },
      pageTop: { get: () => window.scrollY + w.__shift },
      pageLeft: { get: () => 0 },
    });
    Object.defineProperty(window, "visualViewport", { value: fake, configurable: true });
  });
  const page = await ctx.newPage();
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/app/);
  await page.goto("/app/progreso");

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  const header = page.locator("header").first();
  const shiftTo = async (shift: number, short = 0) => {
    await page.evaluate(([s, h]) => {
      const w = window as unknown as { __shift: number; __short: number; visualViewport: EventTarget };
      w.__shift = s;
      w.__short = h;
      w.visualViewport.dispatchEvent(new Event("resize"));
    }, [shift, short]);
  };

  // Normal: barra pegada abajo y encabezado arriba, sin corrimiento
  await shiftTo(0);
  await expect.poll(async () => Math.round((await nav.boundingBox())!.y + (await nav.boundingBox())!.height)).toBe(844);
  await expect.poll(async () => Math.round((await header.boundingBox())!.y)).toBe(0);

  // iOS deja la pantalla corrida 330 px (alto del teclado): todo se corre lo mismo y queda en el borde visible
  await shiftTo(330);
  await expect.poll(async () => Math.round((await nav.boundingBox())!.y + (await nav.boundingBox())!.height)).toBe(844 + 330);
  await expect.poll(async () => Math.round((await header.boundingBox())!.y)).toBe(330);

  // Mientras se escribe en un campo no se toca nada (el teclado está abierto de verdad)
  const input = page.locator("input").first();
  if (await input.count()) {
    await input.focus();
    await expect.poll(async () => Math.round((await header.boundingBox())!.y)).toBe(0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect.poll(async () => Math.round((await header.boundingBox())!.y), { timeout: 5000 }).toBe(330);
  }

  // Se arregla solo: vuelve todo a su lugar
  await shiftTo(0);
  await expect.poll(async () => Math.round((await nav.boundingBox())!.y + (await nav.boundingBox())!.height)).toBe(844);
  await expect.poll(async () => Math.round((await header.boundingBox())!.y)).toBe(0);
  await ctx.close();
});
