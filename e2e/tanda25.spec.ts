import { expect, test, type Page } from "@playwright/test";
import { admin, newCoach } from "../tests/db/helpers";
import { addDays, mondayOf, todayISO } from "../src/lib/dates";

/** Capturas para mostrar (solo con CAPTURAS=carpeta). Espera a que terminen las animaciones de entrada. */
async function snap(page: Page, name: string, project: string, selector?: string) {
  if (!process.env.CAPTURAS) return;
  await page.waitForTimeout(1500);
  const path = `${process.env.CAPTURAS}/${name}-${project}.png`;
  if (selector) await page.locator(selector).screenshot({ path });
  else await page.screenshot({ path, fullPage: name.includes("plan") });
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
  const fri = addDays(monday, 7 + 4);
  const dates = async () => (await admin.from("scheduled_workouts").select("date").eq("athlete_id", id).is("auto_event", null).order("date")).data!.map((r) => r.date);
  const extra = async () => (await admin.from("scheduled_workouts").select("date, workouts(name)").eq("athlete_id", id).not("auto_event", "is", null)).data!;
  const week = async (from: string) =>
    (
      await admin
        .from("scheduled_workouts")
        .select("date, workouts(intensity_pct, workout_items(sets))")
        .eq("athlete_id", id)
        .is("auto_event", null)
        .gte("date", from)
        .lt("date", addDays(from, 7))
    ).data!.map((r) => {
      const w = r.workouts as unknown as { intensity_pct: number; workout_items: { sets: number }[] };
      return [w.intensity_pct, w.workout_items[0].sets];
    });
  const original = await dates();

  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(coach.email);
  await page.getByLabel("Contraseña").fill("clave-segura-123");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/panel/);

  // El entrenador carga un torneo de 4 estrellas el viernes de la segunda semana: la planificación se adapta sola
  await page.goto(`/panel/alumnos/${id}/calendario?mes=${fri.slice(0, 7)}`);
  await page.locator(`[data-date="${fri}"] > button`).click({ position: { x: 12, y: 12 } });
  await page.getByRole("region", { name: "Día elegido" }).getByRole("button", { name: "Evento" }).click();
  await page.getByLabel("Nombre").fill("Abierto de Córdoba");
  await page.getByRole("dialog").getByTestId("estrella-4").click();
  await page.getByRole("button", { name: "Guardar evento" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("plan-adaptado")).toBeVisible();
  await expect(page.getByTestId("aviso-torneo-pisa")).toHaveCount(0);
  await snap(page, "1-adaptado", info.project.name);

  // La sesión del viernes pasó a otro día de esa semana (no se perdió) y bajó la carga
  const after = await dates();
  expect(after).not.toContain(fri);
  expect(after.length).toBe(original.length);
  // El día del torneo se agregó la sesión «Durante el torneo»
  expect((await extra()).map((r) => [r.date, (r.workouts as unknown as { name: string }).name])).toEqual([[fri, "Durante el torneo · Movilidad, fuerza y técnica 30 min"]]);
  expect(await week(monday)).toEqual([[70, 3], [70, 3], [70, 3]]); // descarga: 70 % y 3 series
  expect(await week(addDays(monday, 7))).toEqual([[80, 2], [80, 2], [80, 2]]); // semana de torneo: mismo %, mitad de series
  expect((await week(addDays(monday, 14))).every(([, sets]) => sets === 4)).toBe(true); // después: series normales

  await page.getByTestId("plan-adaptado").click();
  await page.waitForURL(/\/competencias$/);
  await expect(page.getByTestId("sin-choques")).toBeVisible();
  await snap(page, "2-plan", info.project.name);

  // Correr la planificación una semana desde la semana 3
  await page.getByLabel("Correr desde").fill(addDays(monday, 14));
  await page.getByRole("button", { name: "Correr" }).click();
  await expect(page.getByText(/6 sesiones se corrieron una semana/)).toBeVisible();
  expect((await dates()).filter((d) => d >= addDays(monday, 21)).length).toBe(6);

  // Volver a la original: días, % y series como estaban
  await page.getByRole("button", { name: "Volver a la original" }).click();
  await expect(page.getByText("Listo: la planificación volvió a como estaba antes de los torneos.")).toBeVisible();
  expect(await dates()).toEqual(original);
  expect(await week(addDays(monday, 7))).toEqual([[80, 4], [80, 4], [80, 4]]);
  expect(await extra()).toEqual([]);
  await expect(page.getByTestId("volver-original")).toHaveCount(0);

  // Con la original, la sesión vuelve a pisar el torneo: se mueve a mano y se adapta con el botón
  await expect(page.getByTestId("mover-sesion")).toHaveCount(1);
  await snap(page, "3-mover-a-mano", info.project.name, "#acomodar");
  await page.getByRole("button", { name: "Mover 1 sesión" }).click();
  await expect(page.getByText("Listo: 1 sesión movida. La planificación sigue completa.")).toBeVisible();
  await page.getByRole("button", { name: "Adaptar la planificación" }).click();
  await expect(page.getByText(/Listo: la planificación se adaptó/)).toBeVisible();
  expect(await week(addDays(monday, 7))).toEqual([[80, 2], [80, 2], [80, 2]]);
});
