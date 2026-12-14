// «Esta semana» del panel: tocar un alumno abre su ficha (no Seguimiento). Pedido de Manu 14/12.
import { test, expect } from "@playwright/test";
import { newCoach } from "../tests/db/helpers";

test("Esta semana: tocar un alumno abre su ficha", async ({ page }) => {
  const coach = await newCoach("coach-semaforo");
  const { data: ath } = await coach.client
    .from("athletes")
    .insert({ org_id: coach.orgId, first_name: "Bruno", last_name: "Sosa", email: `bruno-${Math.random().toString(36).slice(2, 8)}@test.local` })
    .select("id")
    .single();
  const id = ath!.id as string;

  await page.addInitScript(() => sessionStorage.setItem("fa-splash", "1"));
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(coach.email);
  await page.getByLabel("Contraseña").fill("clave-segura-123");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/panel/);

  const row = page.getByTestId("semaforo").getByRole("link", { name: /Bruno Sosa/ });
  await expect(row).toHaveAttribute("href", `/panel/alumnos/${id}`);
  await row.click();
  await page.waitForURL(new RegExp(`/panel/alumnos/${id}$`));
  await expect(page.getByRole("heading", { name: /Bruno Sosa/ }).first()).toBeVisible();
});
