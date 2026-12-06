import { test, expect, type Page } from "@playwright/test";
import { newCoach } from "../tests/db/helpers";

const PASSWORD = "clave-segura-123";

// 06/12: las listas largas (semáforo, alumnos, rutinas) precargaban una pantalla por renglón apenas
// aparecían. En el plan gratis de Cloudflare eso agotaba el margen de cálculo y la app se frenaba.
// Ahora se precarga solo al apoyar el dedo / pasar el mouse por un enlace.

/** Cuenta los pedidos de pantallas (RSC) que salen mientras corre `fn`. */
async function countRsc(page: Page, fn: () => Promise<void>) {
  const seen: string[] = [];
  const on = (r: import("@playwright/test").Request) => {
    if (r.headers()["rsc"] === "1") seen.push(new URL(r.url()).pathname);
  };
  page.on("request", on);
  await fn();
  page.off("request", on);
  return seen;
}

test("abrir listas largas no precarga una pantalla por renglón; tocar un enlace sigue andando", async ({ page }) => {
  test.setTimeout(90_000);
  const coach = await newCoach("coach-precarga");
  const names = ["Ana", "Bruno", "Carla", "Darío", "Eva", "Fede", "Gonza", "Hugo", "Inés", "Juan"];
  await coach.client.from("athletes").insert(names.map((first_name) => ({ org_id: coach.orgId, first_name, last_name: "Prueba" })));

  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(coach.email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/panel/);

  for (const path of ["/panel", "/panel/alumnos"]) {
    // el mouse queda donde estaba el botón «Ingresar»: se corre a una esquina para no «apoyarlo» sobre un renglón
    await page.mouse.move(0, 0);
    const reqs = await countRsc(page, async () => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1500);
    });
    expect(reqs.filter((p) => p.startsWith("/panel/alumnos/")), `${path} no debe precargar fichas de alumnos`).toEqual([]);
  }

  // Con el mouse encima (o el dedo apoyado) se precarga esa sola pantalla, y el toque la abre.
  const link = page.getByRole("link", { name: /Carla Prueba/ }).first();
  const reqs = await countRsc(page, async () => {
    await link.hover();
    await page.waitForTimeout(800);
  });
  expect(reqs.length).toBeGreaterThanOrEqual(1);
  expect(new Set(reqs).size).toBe(1);
  await link.click();
  await page.waitForURL(/\/panel\/alumnos\/[0-9a-f-]{36}/);
  await expect(page.getByText("Carla Prueba").first()).toBeVisible();
});
