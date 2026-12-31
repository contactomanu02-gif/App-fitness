import { test, expect, type Page } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";
import { addDays, mondayOf, todayISO } from "../src/lib/dates";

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
  // Ejercicios con peso: cada uno trae su recuadro de kilos
  const { data: exs } = await coach.client.from("exercises").select("id").is("org_id", null).eq("category", "fuerza").contains("equipment", ["Barra y discos"]).order("name").limit(8);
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
  // Lo de ayer aparece arriba: «¿La hiciste?» con su semana y el deslizador; lo anterior, abajo
  const card = page.getByTestId("sin-marcar");
  await expect(card).toContainText("Tu semana tiene un hueco");
  // Plegada: se abre al tocar
  await expect(card.getByRole("button", { name: /Deslizá si hiciste/ })).toHaveCount(0);
  await card.getByRole("button", { name: /¿La hiciste\?/ }).click();
  await expect(card).toContainText("Fuerza B");
  await expect(card.getByText("Sin marcar")).toBeVisible();
  // La tarjeta ya muestra la semana: el cuadrito «Tu semana» no se repite (si es la semana actual)
  if (mondayOf(addDays(today, -1)) === mondayOf(today)) await expect(page.getByTestId("progreso-semana")).toHaveCount(0);
  await expect(card.getByRole("link", { name: /también quedó sin marcar/ })).toBeVisible();
  // Un toque no alcanza: hay que deslizar
  const knob = card.getByRole("button", { name: "Deslizá si hiciste Fuerza B completo" });
  await knob.click();
  await expect(card).not.toContainText("¡Sumada!");
  const box = (await knob.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2 + i * 40, box.y + box.height / 2);
  await page.mouse.up();
  await expect(card).toContainText("¡Sumada!");
  await expect(card).toContainText("Hecha · Tu entrenador ya lo ve");
  const { data: b } = await admin.from("scheduled_workouts").select("status, duration_min, session_rpe").eq("id", ids["Fuerza B"]).single();
  expect(b).toEqual({ status: "done", duration_min: 55, session_rpe: null });
  // Lo opcional, después: el esfuerzo se guarda con un toque
  await card.getByRole("button", { name: /qué tan duro fue/ }).click();
  const extras = page.getByTestId("sumar-detalles");
  await extras.getByRole("button", { name: /^Esfuerzo 7/ }).click();
  await expect(extras.getByText("Guardado", { exact: true })).toBeVisible();
  await extras.getByRole("button", { name: "Minutos" }).click();
  await extras.getByRole("button", { name: "Más minutos" }).click();
  await extras.getByRole("button", { name: "Guardar" }).click();
  await expect(extras.getByText("Guardado. Tu entrenador ya lo ve.")).toBeVisible();
  const { data: b2 } = await admin.from("scheduled_workouts").select("duration_min, session_rpe").eq("id", ids["Fuerza B"]).single();
  expect(b2).toEqual({ duration_min: 60, session_rpe: 7 });
  // Sigue con la otra que quedó sin marcar
  await card.getByRole("button", { name: /Te queda otra/ }).click();
  await expect(card).toContainText("¿La hiciste?");
  await expect(card).toContainText("Potencia A");
  await page.reload();
  await expect(page.getByTestId("sin-marcar")).toContainText("Potencia A");

  // La sesión de hoy: «Terminé» fijo abajo abre el recuadro y se guarda con «Guardar» (minutos previstos, kilos anotados)
  await page.goto(`/app/sesion/${ids["Fuerza C"]}`);
  const termine = page.getByTestId("termine");
  await expect(termine).toBeVisible();
  await expect(termine).toBeInViewport();
  // Lo que escriba en los kilos nunca frena el guardado (Julio 14/12: un «0» no lo dejaba guardar)
  await page.getByLabel(/kilos/i).nth(0).fill("20 kg");
  await page.getByLabel(/kilos/i).nth(1).fill("0");
  await page.getByLabel(/kilos/i).nth(2).fill("PC");
  // Enter en el teclado de los kilos no cierra la sesión
  await page.getByLabel(/kilos/i).nth(2).press("Enter");
  // «Terminé» no guarda: abre el recuadro. Un doble toque sin querer tampoco guarda.
  const status = async () => (await admin.from("scheduled_workouts").select("status").eq("id", ids["Fuerza C"]).single()).data!.status;
  const sheet = page.getByRole("dialog", { name: "¿Cómo te fue?" });
  const spot = (await termine.getByRole("button", { name: "Terminé" }).boundingBox())!;
  await page.mouse.dblclick(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Guardar", exact: true })).toBeEnabled();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-1-recuadro.png` });
  expect(await status()).toBe("planned");
  // Lo que anotó sigue ahí si cierra y vuelve a abrir
  await sheet.getByText("7", { exact: true }).click();
  await sheet.getByRole("button", { name: /Molestia, comentario o minutos/ }).click();
  await sheet.getByLabel(/Comentario/).fill("Todo bien");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-2-abierto.png` });
  await sheet.getByRole("button", { name: "Todavía no terminé" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(termine).toBeVisible();
  expect(await status()).toBe("planned");
  await termine.getByRole("button", { name: "Terminé" }).click();
  await expect(sheet.getByLabel(/Comentario/)).toHaveValue("Todo bien");
  await expect(sheet.getByRole("radio", { name: /^Esfuerzo 7/ })).toBeChecked();
  // Un dato que falta se avisa dentro del recuadro, sin perder nada
  await sheet.getByText("Sí", { exact: true }).click();
  await sheet.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(sheet.getByText("Indicá dónde te dolió")).toBeVisible();
  await sheet.getByText("No", { exact: true }).click();
  await sheet.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page).toHaveURL(/\/app\?listo=done/);
  const { data: c } = await admin.from("scheduled_workouts").select("status, duration_min, session_rpe, comment, pain").eq("id", ids["Fuerza C"]).single();
  expect(c).toEqual({ status: "done", duration_min: 55, session_rpe: 7, comment: "Todo bien", pain: false });
  const { data: kg } = await admin.from("set_logs").select("load_kg").eq("scheduled_id", ids["Fuerza C"]);
  expect(kg!.map((k) => Number(k.load_kg))).toEqual([20]);

  // «No pude» abre el cierre con el motivo (el botón fijo no aparece: ya está en el cierre)
  await page.getByTestId("sin-marcar").getByRole("button", { name: /¿La hiciste\?/ }).click();
  await page.getByTestId("sin-marcar").getByRole("link", { name: "No pude" }).click();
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
