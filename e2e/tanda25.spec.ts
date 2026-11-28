import { expect, test, type Page } from "@playwright/test";
import { admin, newCoach } from "../tests/db/helpers";
import { addDays, mondayOf, todayISO } from "../src/lib/dates";

/** Capturas para mostrar (solo con CAPTURAS=carpeta). Espera a que terminen las animaciones de entrada. */
async function snap(page: Page, name: string, project: string, selector?: string) {
  if (!process.env.CAPTURAS) return;
  await page.waitForTimeout(1500);
  const path = `${process.env.CAPTURAS}/${name}-${project}.png`;
  if (selector) await page.locator(selector).screenshot({ path });
  else await page.screenshot({ path });
}

// Torneo cargado DESPUÉS de asignar la planificación: acomodar sin perder nada y volver atrás.
test("torneos sin perder la planificación", async ({ page }, info) => {
  test.setTimeout(120_000);
  const coach = await newCoach("coach-acomodar");
  const monday = addDays(mondayOf(todayISO()), 7);
  const { data: ath } = await coach.client
    .from("athletes")
    .insert({ org_id: coach.orgId, first_name: "Lucía", last_name: "Sosa", training_days: ["lun", "mie", "vie"] })
    .select("id")
    .single();
  const id = ath!.id as string;
  const { data: ex } = await coach.client.from("exercises").select("id").is("org_id", null).limit(1);
  const { data: w } = await coach.client.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza total" }).select("id").single();
  await coach.client.rpc("save_workout", { p_workout: w!.id, p_data: { name: "Fuerza total", intensity_pct: 80, items: [{ exercise_id: ex![0].id, sets: "4", reps: "6" }] } });
  await coach.client.rpc("assign_workout", { p_workout: w!.id, p_athletes: [id], p_start: monday, p_weekdays: [1, 3, 5], p_weeks: 4 });
  // Después aparece un torneo de 4 estrellas el viernes de la segunda semana
  const fri = addDays(monday, 7 + 4);
  await coach.client.from("calendar_events").insert({ org_id: coach.orgId, athlete_id: id, kind: "torneo", title: "Abierto de Córdoba", start_date: fri, end_date: fri, importance: 4 });
  const dates = async () => (await admin.from("scheduled_workouts").select("date").eq("athlete_id", id).order("date")).data!.map((r) => r.date);
  const original = await dates();

  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(coach.email);
  await page.getByLabel("Contraseña").fill("clave-segura-123");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/panel/);

  // El calendario del alumno avisa
  await page.goto(`/panel/alumnos/${id}/calendario?mes=${fri.slice(0, 7)}`);
  await expect(page.getByTestId("aviso-torneo-pisa")).toContainText("1 sesión cae");
  await snap(page, "1-aviso", info.project.name);
  await page.getByTestId("aviso-torneo-pisa").click();
  await page.waitForURL(/\/competencias#acomodar$/);

  const row = page.getByTestId("mover-sesion");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("juega Abierto de Córdoba");
  // Nunca el jueves (activación) ni el sábado (recuperación)
  await expect(row.getByRole("option", { name: new RegExp(`${Number(addDays(fri, -1).slice(8))}/`) })).toHaveCount(0);
  await snap(page, "2-acomodar", info.project.name, "#acomodar");
  await page.getByRole("button", { name: "Mover 1 sesión" }).click();
  await expect(page.getByText("Listo: 1 sesión movida. La planificación sigue completa.")).toBeVisible();
  await expect(page.getByTestId("sin-choques")).toBeVisible();
  const moved = await dates();
  expect(moved).not.toContain(fri);
  expect(moved.length).toBe(original.length);

  // Correr la planificación una semana desde la semana 3
  await page.getByLabel("Correr desde").fill(addDays(monday, 14));
  await page.getByRole("button", { name: "Correr" }).click();
  await expect(page.getByText(/6 sesiones se corrieron una semana/)).toBeVisible();
  expect((await dates()).filter((d) => d >= addDays(monday, 21)).length).toBe(6);

  // Aprobar el plan: la semana de torneo queda con la mitad de series
  await page.getByRole("button", { name: "Aprobar y aplicar" }).click();
  await expect(page.getByText(/Plan aprobado: .*% y las series del plan/)).toBeVisible();
  const { data: wk } = await admin
    .from("scheduled_workouts")
    .select("date, workouts(intensity_pct, workout_items(sets))")
    .eq("athlete_id", id)
    .gte("date", addDays(monday, 7))
    .lt("date", addDays(monday, 14));
  expect(wk!.every((r) => (r.workouts as unknown as { workout_items: { sets: number }[] }).workout_items[0].sets === 2)).toBe(true);
  await snap(page, "3-volver", info.project.name, "#acomodar");

  // Volver a la original
  await page.getByRole("button", { name: "Volver a la original" }).click();
  await expect(page.getByText("Listo: la planificación volvió a como estaba antes de los torneos.")).toBeVisible();
  expect(await dates()).toEqual(original);
  await expect(page.getByTestId("volver-original")).toHaveCount(0);
});
