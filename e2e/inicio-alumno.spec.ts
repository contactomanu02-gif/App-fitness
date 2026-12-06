import { test, expect, type Browser } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";
import { addDays, isoDow, mondayOf, todayISO } from "../src/lib/dates";

const PASSWORD = "clave-segura-123";
const SHOTS = process.env.SHOTS_DIR;

/** Alumno con sesiones asignadas ciertos días de la semana (las semanas anteriores, hechas).
 *  Incluye la semana que viene: si no, un domingo ya no queda ningún «próximo entrenamiento». */
async function athleteWith(name: string, weekdays: number[], comp: boolean) {
  const today = todayISO();
  const monday = mondayOf(today);
  const coach = await newCoach("coach-inicio");
  const email = `inicio-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: name, last_name: "Ríos", email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });

  const { data: exs } = await admin.from("exercises").select("id").is("org_id", null).eq("category", "fuerza").limit(11);
  const { data: w } = await coach.client.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza B" }).select("id").single();
  await coach.client.rpc("save_workout", {
    p_workout: w!.id,
    p_data: { name: "Fuerza B", est_duration_min: 60, intensity_pct: 75, items: exs!.map((e) => ({ exercise_id: e.id, sets: "3", reps: "8" })) },
  });
  const { error } = await coach.client.rpc("assign_workout", { p_workout: w!.id, p_athletes: [ath!.id], p_start: addDays(monday, -21), p_weekdays: weekdays, p_weeks: 5 });
  expect(error).toBeNull();
  await admin.from("scheduled_workouts").update({ status: "done", duration_min: 55, session_rpe: 7 }).eq("athlete_id", ath!.id).lt("date", today);
  if (comp)
    await admin.from("calendar_events").insert({ org_id: coach.orgId, athlete_id: ath!.id, kind: "torneo", title: "Abierto del Litoral", location: "Rosario", importance: 4, start_date: addDays(today, 12), end_date: addDays(today, 13) });
  return { email, today };
}

async function open(browser: Browser, email: string, isMobile: boolean, dark = false) {
  const ctx = await browser.newContext(isMobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "es-AR" } : { locale: "es-AR" });
  if (dark) await ctx.addInitScript(() => localStorage.setItem("theme", "dark"));
  const ap = await ctx.newPage();
  await ap.goto("/ingresar");
  await ap.getByLabel("Email").fill(email);
  await ap.getByLabel("Contraseña").fill(PASSWORD);
  await ap.getByRole("button", { name: "Ingresar" }).click();
  await ap.waitForURL(/\/app/);
  return { ctx, ap };
}

test("inicio del alumno: primero el entrenamiento, después el torneo, la semana y los desafíos plegados", async ({ browser, isMobile }) => {
  test.setTimeout(120_000);
  const today = todayISO();
  const { email } = await athleteWith("Tomás", [...new Set([1, isoDow(today), isoDow(addDays(today, 2))])], true);
  const { ctx, ap } = await open(browser, email, isMobile);

  const hero = ap.getByTestId("entrenamiento-hoy");
  await expect(hero).toContainText("Fuerza B");
  await expect(hero).toContainText("Empezar entrenamiento");
  await expect(ap.getByTestId("proxima-competencia")).toContainText("Abierto del Litoral");
  await expect(ap.getByTestId("proxima-competencia")).toHaveAccessibleName(/Próxima competencia: Abierto del Litoral, faltan 12 días/);
  await expect(ap.getByTestId("cargar-torneo")).toHaveCount(0);
  await expect(ap.getByTestId("progreso-semana")).toContainText(/de \d+ entrenamientos/);
  await expect(ap.getByRole("link", { name: /Racha de 3 semanas/ })).toBeVisible();
  // Ya no está la tarjeta grande de progreso: vive en su pestaña
  await expect(ap.getByText("Tu progreso")).toHaveCount(0);

  // Orden: entrenamiento arriba, competencia y semana en la misma fila, desafíos abajo
  const desafios = ap.getByTestId("desafios");
  const box = async (l: ReturnType<typeof ap.getByTestId>) => (await l.boundingBox())!;
  const [h, comp, sem, des] = [await box(hero), await box(ap.getByTestId("proxima-competencia")), await box(ap.getByTestId("progreso-semana")), await box(desafios)];
  expect(comp.y).toBeGreaterThan(h.y);
  // Competencia y semana van lado a lado (misma fila, competencia a la izquierda)
  expect(Math.abs(comp.y - sem.y)).toBeLessThan(8);
  expect(comp.x).toBeLessThan(sem.x);
  expect(des.y).toBeGreaterThan(Math.max(comp.y, sem.y));

  // Desafíos cerrados: se abren al tocar el título
  await expect(desafios.getByRole("listitem").first()).toBeHidden();
  if (SHOTS && isMobile) {
    await ap.waitForTimeout(900);
    await ap.screenshot({ path: `${SHOTS}/1-dia-con-entrenamiento.png`, fullPage: true, style: "nav.fixed { position: static !important; } header.sticky { position: relative !important; }" });
  }
  await desafios.getByText("Desafíos del mes").click();
  await expect(desafios.getByRole("listitem").first()).toBeVisible();
  await ctx.close();

  if (SHOTS && isMobile) {
    const dark = await open(browser, email, true, true);
    await dark.ap.waitForTimeout(900);
    await dark.ap.screenshot({ path: `${SHOTS}/3-oscuro.png`, fullPage: true, style: "nav.fixed { position: static !important; } header.sticky { position: relative !important; }" });
    await dark.ctx.close();
  }
});

test("inicio del alumno: día libre muestra el próximo y, sin torneos, invita a cargarlos", async ({ browser, isMobile }) => {
  test.setTimeout(120_000);
  const today = todayISO();
  const free = [1, 2, 3, 4, 5, 6, 7].filter((d) => d !== isoDow(today));
  const { email } = await athleteWith("Lucía", [free[0], free[2], free[4]], false);
  const { ctx, ap } = await open(browser, email, isMobile);

  const next = ap.getByTestId("proximo-entrenamiento");
  await expect(next).toContainText("Hoy descansás");
  await expect(next).toContainText("Fuerza B");
  const invite = ap.getByTestId("cargar-torneo");
  await expect(invite).toContainText("¿Cuándo es tu próximo torneo?");
  await ap.getByTestId("desafios").getByText("Desafíos del mes").click();
  await expect(ap.getByTestId("desafios").getByRole("listitem").first()).toBeVisible();
  if (SHOTS && isMobile) {
    await ap.waitForTimeout(900);
    await ap.screenshot({ path: `${SHOTS}/2-dia-libre-desafios-abiertos.png`, fullPage: true, style: "nav.fixed { position: static !important; } header.sticky { position: relative !important; }" });
  }
  await invite.click();
  await ap.waitForURL(/\/app\/calendario/);
  await ctx.close();
});
