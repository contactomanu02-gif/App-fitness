import { test, expect } from "@playwright/test";

// Error 1102 de Cloudflare (plan gratis): si la pantalla sigue cortada después de los reintentos,
// el service worker muestra «Un momento…» en español y la vuelve a cargar sola, en vez del error en inglés.
// Solo en Android: Chromium deja simular las respuestas que pide el service worker (WebKit no).
test.setTimeout(60_000);
test("pantalla cortada por Cloudflare: «Un momento…» y se abre sola cuando vuelve", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "WebKit no deja simular los pedidos del service worker");
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  for (let i = 0; i < 5 && !(await page.evaluate(() => !!navigator.serviceWorker.controller)); i++) await page.reload();

  let cortes = 4; // los 3 intentos del service worker + uno más: la primera recarga también se corta
  let pedidos = 0;
  await context.route("**/privacidad", (route) => {
    if (!route.request().headers()["rsc"]) pedidos++;
    if (!route.request().headers()["rsc"] && cortes > 0) {
      cortes--;
      return route.fulfill({ status: 503, contentType: "text/html", body: "<h1>Error 1102</h1><p>Worker exceeded resource limits</p>" });
    }
    return route.continue();
  });

  await page.goto("/privacidad");
  await expect(page.getByRole("heading", { name: "Un momento…" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("1102");
  await expect(page.getByRole("button", { name: "Reintentar ahora" })).toBeVisible();
  // Se recarga sola (6 s y 10 s) y aparece la pantalla de verdad.
  await expect(page.getByRole("heading", { name: "Política de privacidad" })).toBeVisible({ timeout: 30_000 });
  expect(cortes).toBe(0);
  // Mientras Cloudflare corta, cada recarga pide una sola vez (no 3): 3 + 1 + 1 (la buena).
  expect(pedidos).toBe(5);
});
