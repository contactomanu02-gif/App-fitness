import { test, expect, type Page } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";
import { isoDow, mondayOf, todayISO } from "../src/lib/dates";

const PASSWORD = "clave-segura-123";
const SHOTS = process.env.SHOTS_DIR;

async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/(panel|app)/);
}

test("test de máximos: el entrenador lo carga y los kilos de cada % salen de ahí", async ({ page, browser, isMobile }) => {
  test.setTimeout(150_000);
  const today = todayISO();
  const coach = await newCoach("coach-maximos");
  const email = `maximos-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: "Sofi", last_name: "Paz", email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });

  const names = ["Sentadilla con barra", "Sentadilla frontal", "Press plano con barra"];
  const { data: exs } = await admin.from("exercises").select("id, name").is("org_id", null).in("name", names);
  const idOf = (n: string) => exs!.find((e) => e.name === n)!.id;
  const { data: w } = await coach.client.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza base" }).select("id").single();
  await coach.client.rpc("save_workout", {
    p_workout: w!.id,
    p_data: {
      name: "Fuerza base",
      items: [
        { exercise_id: idOf("Sentadilla con barra"), group_label: "A", sets: "4", reps: "5" },
        { exercise_id: idOf("Sentadilla frontal"), group_label: "A", sets: "3", reps: "5" },
        { exercise_id: idOf("Press plano con barra"), group_label: "B", sets: "4", reps: "5" },
      ],
    },
  });
  const { error } = await coach.client.rpc("assign_workout", { p_workout: w!.id, p_athletes: [ath!.id], p_start: mondayOf(today), p_weekdays: [isoDow(today)], p_weeks: 1 });
  expect(error).toBeNull();
  const { data: sch } = await admin.from("scheduled_workouts").select("id, workout_id").eq("athlete_id", ath!.id).single();
  await admin.from("workouts").update({ intensity_pct: 80 }).eq("id", sch!.workout_id);

  // ---- Entrenador: desde la ficha, el botón avisa que no tiene test
  await login(page, coach.email);
  await page.goto(`/panel/alumnos/${ath!.id}`);
  const btn = page.getByRole("link", { name: /Test de máximos/ });
  await expect(btn).toContainText("Sin test");
  await btn.click();
  await page.getByRole("link", { name: "Cargar test" }).first().click();
  await page.waitForURL(/maximos\/nuevo/);

  const row = (n: string) => page.getByTestId("fila-maximo").filter({ has: page.getByText(n, { exact: true }) });
  await expect(page.getByTestId("fila-maximo")).toHaveCount(6); // los básicos propuestos
  await page.getByLabel("Kilos de Sentadilla con barra").fill("100");
  await page.getByLabel("Repeticiones de Sentadilla con barra").fill("5");
  await expect(row("Sentadilla con barra")).toContainText("Máximo: 116,6 kg (estimado)");
  await page.getByLabel("Kilos de Press plano con barra").fill("70");
  await expect(row("Press plano con barra")).toContainText("Máximo: 70 kg (real)");
  // Suma un ejercicio de la biblioteca y quita uno que no hizo
  await page.getByLabel("Sumar ejercicio").selectOption({ label: "Sentadilla frontal" });
  await page.getByRole("button", { name: "Sumar" }).click();
  await page.getByLabel("Kilos de Sentadilla frontal").fill("80");
  await page.getByLabel("Repeticiones de Sentadilla frontal").fill("3");
  await page.getByRole("button", { name: "Quitar Hip thrust" }).click();
  await expect(page.getByTestId("fila-maximo")).toHaveCount(6);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-cargar-test-${isMobile ? "celular" : "escritorio"}.png`, fullPage: true });
  await page.getByRole("button", { name: "Guardar test" }).click();
  await page.waitForURL(/maximos\?guardado=1/);

  const tabla = page.getByTestId("tabla-maximos");
  await expect(tabla.locator("tr").filter({ hasText: "Sentadilla con barra" })).toContainText("116,6 kg");
  // 80 % de 116,6 = 93,3 → 92,5 (lo que se puede cargar)
  await expect(tabla.locator("tr").filter({ hasText: "Sentadilla con barra" }).locator("td").nth(7)).toHaveText("92,5");
  await expect(page.getByTestId("estado-retest")).toContainText("Re-test sugerido desde el");
  if (SHOTS) await page.waitForTimeout(800);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-maximos-${isMobile ? "celular" : "escritorio"}.png`, fullPage: true });

  // ---- Alumno: la sesión al 80 % ya trae los kilos del test
  const ctx = await browser.newContext(isMobile ? { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true } : {});
  const ap = await ctx.newPage();
  await login(ap, email);
  await ap.goto(`/app/sesion/${sch!.id}`);
  const card = (n: string) => ap.getByTestId("ejercicio").filter({ has: ap.getByText(n, { exact: true }) });
  // 116,6 kg al 80 % con 5 repeticiones: 87,5 a 92,5 kg
  await expect(card("Sentadilla con barra").getByTestId("peso-sugerido")).toContainText("87,5 a 92,5 kg");
  await expect(card("Sentadilla con barra").getByTestId("peso-sugerido")).toContainText("Calculado con tus 100 kg del");
  await expect(card("Press plano con barra").getByTestId("peso-sugerido")).toContainText("52,5 a 55 kg");
  if (SHOTS && isMobile) {
    await card("Sentadilla con barra").scrollIntoViewIfNeeded();
    await ap.waitForTimeout(800);
    await ap.screenshot({ path: `${SHOTS}/3-alumno-kilos.png` });
  }
  // Recién testeado: al cerrar no le pide los kilos de los ejercicios comunes…
  await ap.locator("#cerrar").getByText("Sí, lo hice completo").click();
  await expect(ap.locator("#cerrar").getByText("¿Qué tan difícil fue?")).toBeVisible();
  // …salvo los básicos clave, que se piden siempre (con los kilos del test listos para confirmar con un toque)
  const kilos = ap.getByTestId("kilos-usados");
  await expect(kilos.getByTestId("kilos-ejercicio")).toHaveCount(3);
  await expect(kilos.getByTestId("kilos-ejercicio").filter({ hasText: "Básico" })).toHaveCount(3);
  await expect(kilos.getByRole("button", { name: /^Usé / }).first()).toBeVisible();
  if (SHOTS && isMobile) await kilos.screenshot({ path: `${SHOTS}/4-basicos-para-confirmar.png` });
  if (SHOTS && isMobile) await ap.locator("#cerrar").screenshot({ path: `${SHOTS}/5-cierre-completo.png` });
  // Y no tiene acceso a la página del entrenador
  await ap.goto(`/panel/alumnos/${ath!.id}/maximos`);
  await expect(ap).not.toHaveURL(/\/panel\/alumnos/);
  await ctx.close();

  // ---- Seguimiento muestra el test como origen del máximo; la ficha ya no avisa
  await page.goto(`/panel/alumnos/${ath!.id}/seguimiento`);
  await expect(page.getByTestId("maximos-estimados").locator("li").filter({ hasText: "Sentadilla con barra" })).toContainText("Test: 100 kg × 5");
  await page.goto(`/panel/alumnos/${ath!.id}`);
  await expect(page.getByRole("link", { name: /Test de máximos/ })).not.toContainText("Sin test");
});
