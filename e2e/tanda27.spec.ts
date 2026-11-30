import { test, expect } from "@playwright/test";
import { newCoach } from "../tests/db/helpers";

const PASSWORD = "clave-segura-123";

// Revisión general 30/11: páginas que no existen, en español y con salida, y la app más liviana.
test("página inexistente: mensaje en español y botón para volver", async ({ page }) => {
  const res = await page.goto("/esto-no-existe");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("could not be found");
  await page.getByRole("link", { name: "Ir al inicio" }).click();
  await expect(page).toHaveURL(/\/$|\/ingresar|\/acceso/);
});

test("ficha de un alumno inexistente: mensaje en español", async ({ page }) => {
  const coach = await newCoach("coach-404");
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(coach.email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/panel/);
  await page.goto("/panel/alumnos/00000000-0000-0000-0000-000000000000");
  await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
});
