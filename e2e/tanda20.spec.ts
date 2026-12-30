import { test, expect, type Page } from "@playwright/test";
import { admin, anon, newCoach } from "../tests/db/helpers";
import { addDays, isoDow, mondayOf, todayISO } from "../src/lib/dates";

const PASSWORD = "clave-segura-123";
const SHOTS = process.env.SHOTS_DIR;

async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/(panel|app)/);
}

test("kilos sugeridos automáticos: anota lo que usó y la próxima sesión se ajusta sola", async ({ page, browser, isMobile }) => {
  test.setTimeout(150_000);
  const today = todayISO();
  const coach = await newCoach("coach-kilos");
  const email = `kilos-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: "Juan", last_name: "Ríos", email }).select("id").single();
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });

  const names = ["Plancha", "Sentadilla con barra", "Prensa", "Estocada lateral"];
  const { data: exs } = await admin.from("exercises").select("id, name").is("org_id", null).in("name", names);
  const idOf = (n: string) => exs!.find((e) => e.name === n)!.id;
  const { data: w } = await coach.client.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza piernas" }).select("id").single();
  await coach.client.rpc("save_workout", {
    p_workout: w!.id,
    p_data: {
      name: "Fuerza piernas",
      items: [
        { exercise_id: idOf("Plancha"), group_label: "A", sets: "3", reps: "30 seg" },
        { exercise_id: idOf("Estocada lateral"), group_label: "A", sets: "1", reps: "8 c/lado", notes: "sin peso" },
        { exercise_id: idOf("Sentadilla con barra"), group_label: "B", sets: "4", reps: "5" },
        { exercise_id: idOf("Prensa"), group_label: "B", sets: "4", reps: "5" },
      ],
    },
  });
  // Hoy y dentro de una semana, al 80 %
  const { error } = await coach.client.rpc("assign_workout", { p_workout: w!.id, p_athletes: [ath!.id], p_start: mondayOf(today), p_weekdays: [isoDow(today)], p_weeks: 2 });
  expect(error).toBeNull();
  const { data: sch } = await admin.from("scheduled_workouts").select("id, date, workout_id").eq("athlete_id", ath!.id).order("date");
  expect(sch!.map((s) => s.date)).toEqual([today, addDays(today, 7)]);
  await admin.from("workouts").update({ intensity_pct: 80 }).in("id", sch!.map((s) => s.workout_id));

  const ctx = await browser.newContext(isMobile ? { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true } : {});
  const ap = await ctx.newPage();
  await login(ap, email);
  await ap.goto(`/app/sesion/${sch![0].id}`);
  const card = (n: string) => ap.getByTestId("ejercicio").filter({ hasText: n });
  // Captura en modo oscuro con los ejercicios a la vista
  const shotDark = async (file: string) => {
    await ap.evaluate(() => document.documentElement.classList.add("dark"));
    await card("Sentadilla con barra").evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 140));
    await ap.waitForTimeout(300);
    await ap.screenshot({ path: `${SHOTS}/${file}.png` });
  };
  // Sin datos todavía: la prensa no tiene kilos
  await expect(card("Prensa").getByTestId("peso-sugerido")).toContainText("Elegí un peso");

  // Mientras entrena, anota los kilos en el recuadro rojo de cada ejercicio (la plancha y la estocada indicada «sin peso» no tienen)
  await expect(ap.getByTestId("kg-box")).toHaveCount(2);
  await expect(card("Prensa").getByTestId("kg-box")).toContainText("¿Kilos?"); // sin datos todavía
  if (SHOTS && isMobile) await shotDark("0-sin-datos");
  await card("Prensa").getByLabel("Kilos en Prensa").fill("100");
  await card("Sentadilla con barra").getByLabel("Kilos en Sentadilla con barra").fill("90");
  if (SHOTS && isMobile) await card("Prensa").screenshot({ path: `${SHOTS}/1-recuadro-kilos.png` });
  // Si recarga la página, lo anotado sigue ahí
  await ap.reload();
  await expect(card("Prensa").getByLabel("Kilos en Prensa")).toHaveValue("100");
  // Con internet lento: lo que anota antes de que termine de cargar la página también queda guardado.
  // Va en otra ventana sin service worker, que si no entrega el código guardado y no se puede demorar.
  const slowCtx = await browser.newContext({ storageState: await ctx.storageState(), serviceWorkers: "block" });
  const slow = await slowCtx.newPage();
  let go = () => {};
  const loaded = new Promise<void>((r) => (go = r));
  await slow.route("**/_next/static/chunks/**", async (r) => {
    await loaded;
    await r.continue();
  });
  await slow.goto(`/app/sesion/${sch![0].id}`, { waitUntil: "commit" });
  const slowKg = slow.getByLabel("Kilos en Sentadilla con barra");
  await slowKg.fill("90,5");
  go();
  await expect.poll(() => slow.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith("kg:")).map(([, v]) => v))).toContain("90,5");
  await expect(slowKg).toHaveValue("90,5");
  await slowCtx.close();
  // Al cerrar la sesión se guarda todo junto
  const cerrar = ap.locator("#cerrar");
  await cerrar.getByText("Sí, lo hice completo").click();
  await cerrar.getByText("7", { exact: true }).first().click();
  await cerrar.getByRole("button", { name: "Guardar" }).click();
  await ap.waitForURL(/\/app\?listo=done/);

  const { data: logs } = await admin.from("set_logs").select("load_kg, feel, est_max_kg, exercises(name)").eq("scheduled_id", sch![0].id);
  const byName = Object.fromEntries((logs ?? []).map((l) => [(l.exercises as unknown as { name: string }).name, l]));
  // 100 kg × 5 al 80 % «justo» (le sobraron 3) ⇒ calculadora de RM con 8 repeticiones: 127,7 kg
  expect(byName["Prensa"]).toMatchObject({ load_kg: 100, feel: "justo", est_max_kg: 127.7 });
  expect(byName["Sentadilla con barra"]).toMatchObject({ load_kg: 90, feel: "justo" });
  expect(Number(byName["Sentadilla con barra"].est_max_kg)).toBeGreaterThan(100);

  // La sesión siguiente ya trae los kilos calculados con eso
  await ap.goto(`/app/sesion/${sch![1].id}`);
  await expect(card("Prensa").getByTestId("peso-sugerido")).toContainText("95 a 102,5 kg para arrancar");
  await expect(card("Prensa").getByTestId("peso-sugerido")).toContainText("Calculado con tus 100 kg del");
  await expect(card("Sentadilla con barra").getByTestId("peso-sugerido")).toContainText("Calculado con tus 90 kg del");
  // La estocada admite mancuernas y ya hay sentadilla para calcularla, pero está indicada «sin peso»: ni kilos ni recuadro
  await expect(card("Estocada lateral")).toContainText("sin peso");
  await expect(card("Estocada lateral").getByTestId("peso-sugerido")).toHaveCount(0);
  await expect(card("Estocada lateral").getByTestId("kg-box")).toHaveCount(0);
  if (SHOTS && isMobile) await card("Estocada lateral").screenshot({ path: `${SHOTS}/2b-sin-peso.png` });
  if (SHOTS && isMobile) await card("Prensa").screenshot({ path: `${SHOTS}/2-kilos-ajustados.png` });
  // El recuadro trae de fondo los kilos sugeridos y está vacío hasta que anota
  await expect(card("Prensa").getByLabel("Kilos en Prensa")).toHaveValue("");
  await expect(card("Prensa").getByLabel("Kilos en Prensa")).toHaveAttribute("placeholder", "95");
  await expect(card("Prensa").getByTestId("kg-box")).toContainText("Kilos sugeridos");
  // Pasado un mes vuelve a «¿Kilos?» (sin sugerido de fondo), pero lo anotado sigue guardado
  const old = new Date(Date.now() - 40 * 86_400_000).toISOString();
  await admin.from("set_logs").update({ logged_at: old }).eq("scheduled_id", sch![0].id);
  await ap.reload();
  await expect(card("Prensa").getByTestId("kg-box")).toContainText("¿Kilos?");
  await expect(card("Prensa").getByLabel("Kilos en Prensa")).toHaveAttribute("placeholder", "—");
  if (SHOTS && isMobile) await shotDark("0b-paso-un-mes");
  await admin.from("set_logs").update({ logged_at: new Date().toISOString() }).eq("scheduled_id", sch![0].id);
  await ctx.close();

  // El entrenador ve el máximo estimado de cada ejercicio
  await login(page, coach.email);
  await page.goto(`/panel/alumnos/${ath!.id}/seguimiento`);
  const maxs = page.getByTestId("maximos-estimados");
  await expect(maxs.locator("li").filter({ hasText: "Prensa" })).toContainText("127,7 kg");
  await expect(maxs.locator("li").filter({ hasText: "Prensa" })).toContainText("Usó 100 kg");
  if (SHOTS && !isMobile) await maxs.screenshot({ path: `${SHOTS}/3-panel-maximos.png` });
});
