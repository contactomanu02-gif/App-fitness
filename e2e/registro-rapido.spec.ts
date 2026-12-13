import { test, expect, type Page } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";
import { addDays, todayISO } from "../src/lib/dates";

// Pedido de Manu (12/12): muchos alumnos entrenan y no registran. Registrar tiene que ser un toque:
// botón «Terminé» fijo en la sesión y «Te quedó sin marcar» en el inicio (no en semanas de torneo).
const PASSWORD = "clave-segura-123";

async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/(panel|app)/);
}

test("registrar en un toque: «Terminé» en la sesión y «Te quedó sin marcar» en el inicio", async ({ page }) => {
  test.setTimeout(90_000);
  const today = todayISO();
  const coach = await newCoach("coach-registro-rapido");
  const email = `rr-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: "Juan", last_name: "Pérez", email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });
  const { data: exs } = await coach.client.from("exercises").select("id").is("org_id", null).order("name").limit(8);
  const items = exs!.map((e) => ({ exercise_id: e.id, sets: "3", reps: "8", load: "", rest_sec: "" }));
  const ids: Record<string, string> = {};
  for (const [name, date] of [
    ["Potencia A", addDays(today, -3)],
    ["Fuerza B", addDays(today, -1)],
    ["Fuerza C", today],
  ] as const) {
    const { data: w } = await coach.client.from("workouts").insert({ org_id: coach.orgId, name, est_duration_min: 55 }).select("id").single();
    await coach.client.rpc("save_workout", {
      p_workout: w!.id,
      p_data: { name, est_duration_min: 55, items },
    });
    await coach.client.rpc("assign_workout", {
      p_workout: w!.id,
      p_athletes: [ath!.id],
      p_start: date,
      p_weekdays: [((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1],
      p_weeks: 1,
    });
    const { data: s } = await admin.from("scheduled_workouts").select("id").eq("athlete_id", ath!.id).eq("date", date).single();
    ids[name] = s!.id;
  }

  await login(page, email);
  // Lo de ayer aparece arriba, con los 3 botones; lo anterior, en una lista
  const card = page.getByTestId("sin-marcar");
  await expect(card).toContainText("Te quedó sin marcar");
  await expect(card).toContainText("Fuerza B");
  await expect(card.getByRole("link", { name: /Potencia A/ })).toBeVisible();
  await card.getByRole("button", { name: "Hice Fuerza B completo" }).click();
  await expect(page).toHaveURL(/\/app\?listo=done/);
  await expect(page.getByText("¡Listo! Quedó guardado")).toBeVisible();
  // Lo opcional, después: el esfuerzo se guarda con un toque
  const extras = page.getByTestId("sumar-detalles");
  await extras.getByRole("button", { name: /^Esfuerzo 7/ }).click();
  await expect(extras.getByText("Guardado", { exact: true })).toBeVisible();
  await extras.getByRole("button", { name: "Minutos" }).click();
  await extras.getByRole("button", { name: "Más minutos" }).click();
  await extras.getByRole("button", { name: "Guardar" }).click();
  await expect(extras.getByText("Guardado. Tu entrenador ya lo ve.")).toBeVisible();
  const { data: b } = await admin.from("scheduled_workouts").select("status, duration_min, session_rpe").eq("id", ids["Fuerza B"]).single();
  expect(b).toEqual({ status: "done", duration_min: 60, session_rpe: 7 });
  // Ahora queda solo Potencia A
  await expect(page.getByTestId("sin-marcar")).toContainText("Potencia A");
  await expect(page.getByTestId("sin-marcar")).not.toContainText("Fuerza B");

  // La sesión de hoy: «Terminé» fijo abajo, un toque y listo (minutos previstos, kilos anotados)
  await page.goto(`/app/sesion/${ids["Fuerza C"]}`);
  const termine = page.getByTestId("termine");
  await expect(termine).toBeVisible();
  await expect(termine).toBeInViewport();
  await page.getByLabel(/kilos/i).first().fill("20");
  await termine.getByRole("button", { name: "Terminé" }).click();
  await expect(page).toHaveURL(/\/app\?listo=done/);
  const { data: c } = await admin.from("scheduled_workouts").select("status, duration_min, session_rpe").eq("id", ids["Fuerza C"]).single();
  expect(c).toEqual({ status: "done", duration_min: 55, session_rpe: null });
  const { data: kg } = await admin.from("set_logs").select("load_kg").eq("scheduled_id", ids["Fuerza C"]);
  expect(kg!.map((k) => Number(k.load_kg))).toEqual([20]);

  // «No pude» abre el cierre con el motivo
  await page
    .getByTestId("sin-marcar")
    .getByRole("link", { name: /Potencia A/ })
    .click();
  await expect(page.getByRole("heading", { name: "¿Hiciste el entrenamiento?" })).toBeVisible();
  // Ya está en el cierre: el botón fijo se esconde
  await expect(page.getByTestId("termine")).toHaveCount(0);
  await page.goto(`/app/sesion/${ids["Potencia A"]}?estado=skipped#cerrar`);
  await expect(page.getByLabel("¿Por qué no la pudiste hacer?")).toBeVisible();
  await expect(page.getByTestId("termine")).toHaveCount(0);

  // Semana de torneo: registrar es opcional, no se le pide
  await coach.client
    .from("calendar_events")
    .insert({ org_id: coach.orgId, athlete_id: ath!.id, kind: "torneo", title: "Abierto", start_date: addDays(today, -3), end_date: addDays(today, -3) });
  await page.goto("/app");
  await expect(page.getByText(/Buen día|Buenas tardes|Buenas noches/)).toBeVisible();
  await expect(page.getByTestId("sin-marcar")).toHaveCount(0);
});
