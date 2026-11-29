import { expect, test, type Page } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";
import { addDays, mondayOf, todayISO } from "../src/lib/dates";

const PASSWORD = "clave-segura-123";
const SHOTS = process.env.SHOTS_DIR;
const DURING = "Durante el torneo · Movilidad, fuerza y técnica 30 min";

async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/(panel|app)/);
}

async function shot(page: Page, name: string, project: string, height = 2400) {
  if (!SHOTS) return;
  const vp = page.viewportSize()!;
  await page.setViewportSize({ width: vp.width, height });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/${name}-${project}.png` });
  await page.setViewportSize(vp);
}

// Al cargar un torneo, la app reestructura sola: agrega «Durante el torneo» y quita lo que no tiene lugar.
test("torneo: la planificación agrega y quita sesiones", async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const coach = await newCoach("coach-agrega");
  const email = `aq-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client
    .from("athletes")
    .insert({ org_id: coach.orgId, first_name: "Lucía", last_name: "Paz", email, training_days: ["lun", "mar", "mie", "jue", "vie", "sab", "dom"] })
    .select("id")
    .single();
  const id = ath!.id as string;
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });

  const { data: ex } = await coach.client.from("exercises").select("id").is("org_id", null).eq("name", "Sentadilla goblet").single();
  const { data: w } = await coach.client.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza total" }).select("id").single();
  await coach.client.rpc("save_workout", { p_workout: w!.id, p_data: { name: "Fuerza total", intensity_pct: 80, items: [{ exercise_id: ex!.id, sets: "4", reps: "6" }] } });
  // Entrena todos los días: la semana del torneo no tiene lugar para mover nada
  const monday = addDays(mondayOf(todayISO()), 7);
  await coach.client.rpc("assign_workout", { p_workout: w!.id, p_athletes: [id], p_start: monday, p_weekdays: [1, 2, 3, 4, 5, 6, 7], p_weeks: 2 });
  const wed = addDays(monday, 2);
  const thu = addDays(monday, 3);
  const rows = async () =>
    (await admin.from("scheduled_workouts").select("date, auto_event, workouts(name)").eq("athlete_id", id).order("date")).data!.map((r) => ({
      date: r.date,
      auto: !!r.auto_event,
      name: (r.workouts as unknown as { name: string }).name,
    }));
  const original = (await rows()).map((r) => r.date);
  expect(original).toHaveLength(14);

  await login(page, coach.email);
  // Torneo de 4 estrellas miércoles y jueves
  await page.goto(`/panel/alumnos/${id}/calendario?mes=${wed.slice(0, 7)}`);
  await page.locator(`[data-date="${wed}"] > button`).click({ position: { x: 12, y: 12 } });
  await page.getByRole("region", { name: "Día elegido" }).getByRole("button", { name: "Evento" }).click();
  await page.getByLabel("Nombre").fill("Abierto del Litoral");
  await page.getByLabel("Hasta").fill(thu);
  await page.getByRole("dialog").getByTestId("estrella-4").click();
  await page.getByRole("button", { name: "Guardar evento" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("plan-adaptado")).toBeVisible();
  await expect(page.getByTestId("aviso-torneo-pisa")).toHaveCount(0);

  // Martes (día antes) y miércoles y jueves (torneo): sin lugar esa semana → se quitan.
  // Miércoles y jueves: «Durante el torneo».
  const after = await rows();
  expect(after.filter((r) => r.auto).map((r) => [r.date, r.name])).toEqual([[wed, DURING], [thu, DURING]]);
  const own = after.filter((r) => !r.auto).map((r) => r.date);
  expect(own).toHaveLength(11);
  for (const d of [addDays(monday, 1), wed, thu]) expect(own).not.toContain(d);
  // La sesión modelo quedó en la biblioteca y sigue las reglas
  const { data: model } = await admin
    .from("workouts")
    .select("est_duration_min, intensity_pct, workout_items(group_label, sort_order, exercises(name))")
    .eq("org_id", coach.orgId)
    .is("athlete_id", null)
    .eq("name", DURING)
    .single();
  expect(model!.est_duration_min).toBe(30);
  expect(model!.intensity_pct).toBe(60);
  const items = [...model!.workout_items].sort((a, b) => a.sort_order - b.sort_order);
  expect((items[0].exercises as unknown as { name: string }).name).toBe("Dead bug");
  const names = items.map((i) => (i.exercises as unknown as { name: string }).name);
  for (const n of ["Rotación de cadera 90/90", "Sentadilla goblet", "Swing en polea", "Estiramiento de psoas"]) expect(names).toContain(n);

  await page.getByTestId("plan-adaptado").click();
  await page.waitForURL(/\/competencias$/);
  await expect(page.getByTestId("volver-original")).toBeVisible();
  await expect(page.getByTestId("sin-choques")).toBeVisible();
  await page.locator("#acomodar").evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80));
  await shot(page, "2-acomodar", info.project.name, 1600);

  // El alumno ve la sesión «Durante el torneo» ese día (sin nada de IA)
  const stCtx = await browser.newContext({ ...(info.project.use as object), locale: "es-AR" });
  const stPage = await stCtx.newPage();
  await login(stPage, email);
  await stPage.goto("/app");
  await expect(stPage.getByText(/\bIA\b|Claude|[Ii]nteligencia artificial/)).toHaveCount(0);
  const { data: sched } = await admin.from("scheduled_workouts").select("id").eq("athlete_id", id).eq("date", wed).not("auto_event", "is", null).single();
  await stPage.goto(`/app/sesion/${sched!.id}`);
  await expect(stPage.getByText(DURING).first()).toBeVisible();
  await expect(stPage.getByText("Swing en polea").first()).toBeVisible();
  await expect(stPage.getByText("Entrada en calor", { exact: true })).toHaveCount(1);
  await shot(stPage, "3-alumno-durante", info.project.name, 3000);
  await stCtx.close();

  // Volver a la original: lo agregado se va y lo quitado vuelve a su día
  await page.getByRole("button", { name: "Volver a la original" }).click();
  await expect(page.getByText("Listo: la planificación volvió a como estaba antes de los torneos.")).toBeVisible();
  expect((await rows()).filter((r) => r.auto)).toEqual([]);
  expect((await rows()).map((r) => r.date)).toEqual(original);

  // Ahora pisan el torneo: se pueden quitar a mano
  await expect(page.getByTestId("mover-sesion")).toHaveCount(3);
  const first = page.getByTestId("mover-sesion").first();
  await first.getByRole("combobox").selectOption({ label: "Quitarla por el torneo" });
  await shot(page, "4-quitar-a-mano", info.project.name, 1800);
  await page.getByRole("button", { name: "Quitar 1 sesión" }).click();
  await expect(page.getByText(/Listo: 1 sesión quitada\. Si cambiás de idea, «Volver a la original» las devuelve\./)).toBeVisible();
  expect((await rows()).length).toBe(13);

  // Si se borra el torneo, lo quitado vuelve solo
  await page.goto(`/panel/alumnos/${id}/calendario?mes=${wed.slice(0, 7)}`);
  await page.locator(`[data-date="${wed}"] > button`).click({ position: { x: 12, y: 12 } });
  await page.getByRole("button", { name: "Editar Abierto del Litoral" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(async () => (await rows()).map((r) => r.date)).toEqual(original);
});
