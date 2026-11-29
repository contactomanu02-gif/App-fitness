import { test, expect, type Page } from "@playwright/test";
import { admin, newCoach } from "../tests/db/helpers";
import { todayISO } from "../src/lib/dates";

const PASSWORD = "clave-segura-123";
const SHOTS = process.env.SHOTS_DIR;

async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/(panel|app)/);
}

async function shot(page: Page, opts: { path: string }) {
  await page.waitForTimeout(1200); // termina la animación de entrada
  await page.screenshot(opts);
}

test("vista alumno: el entrenador lee la sesión y la planificación como las ve el alumno", async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  const coach = await newCoach("coach-vista");
  const c = coach.client;
  const org = coach.orgId;
  const names = ["Plancha", "Abdominales cortos (crunch)", "Sentadilla con barra", "Press plano con barra", "Polea al pecho", "Peso muerto con barra"];
  const { data: exs } = await admin.from("exercises").select("id, name").is("org_id", null).in("name", names);
  const idOf = (n: string) => exs!.find((e) => e.name === n)!.id;
  const items = [
    { exercise_id: idOf("Plancha"), group_label: "A", sets: "3", reps: "30 seg" },
    { exercise_id: idOf("Abdominales cortos (crunch)"), group_label: "A", sets: "3", reps: "20" },
    { exercise_id: idOf("Sentadilla con barra"), group_label: "B", sets: "4", reps: "8", notes: "Bajá controlado" },
    { exercise_id: idOf("Press plano con barra"), group_label: "B", sets: "4", reps: "8" },
    { exercise_id: idOf("Polea al pecho"), group_label: "B", sets: "4", reps: "8" },
  ];

  // Planificación de 2 semanas: lunes y jueves
  const { data: prog } = await c.from("programs").insert({ org_id: org, name: "Fuerza base" }).select("id").single();
  const { data: block } = await c.from("program_blocks").insert({ program_id: prog!.id, org_id: org, name: "Bloque 1", weeks: 2 }).select("id").single();
  const ids: Record<string, string> = {};
  for (const w of [1, 2])
    for (const d of [1, 4]) {
      const name = `${d === 1 ? "Piernas y pecho" : "Espalda y piernas"} S${w}`;
      const { data: row } = await c
        .from("workouts")
        .insert({ org_id: org, program_id: prog!.id, block_id: block!.id, week_index: w, day_index: d, name, intensity_pct: w === 1 ? 75 : 80 })
        .select("id")
        .single();
      ids[name] = row!.id;
      const its = d === 1 ? items : [...items.slice(0, 2), { exercise_id: idOf("Peso muerto con barra"), group_label: "B", sets: "4", reps: "6" }];
      const { error } = await c.rpc("save_workout", { p_workout: row!.id, p_data: { name, intensity_pct: w === 1 ? 75 : 80, items: its } });
      expect(error).toBeNull();
    }

  await login(page, coach.email);

  // Sesión: «Editar» muestra el editor; «Vista alumno» la muestra como el celular del alumno, sin editar nada.
  await page.goto(`/panel/rutinas/sesion/${ids["Piernas y pecho S1"]}`);
  await expect(page.getByRole("link", { name: "Editar" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Vista alumno" }).click();
  await page.waitForURL(/vista=alumno/);
  const view = page.getByTestId("vista-alumno");
  await expect(view).toBeVisible();
  await expect(view.getByText("Bloque 1", { exact: true })).toBeVisible();
  await expect(view.getByText("Bloque 2", { exact: true })).toBeVisible();
  await expect(view.getByTestId("ejercicio")).toHaveCount(5);
  await expect(view.getByTestId("ejercicio").filter({ hasText: "Sentadilla con barra" })).toContainText("4 × 8");
  await expect(view.getByTestId("ejercicio").filter({ hasText: "Sentadilla con barra" })).toContainText("Bajá controlado");
  await expect(view.getByTestId("guia-intensidad")).toContainText("75%");
  // Sin alumno: no hay kilos, solo cuántas repeticiones tienen que sobrar
  await expect(view.getByTestId("ejercicio").filter({ hasText: "Sentadilla con barra" }).getByTestId("peso-sugerido")).toContainText("Elegí un peso");
  await expect(page.getByRole("button", { name: "Guardar" })).toHaveCount(0);
  if (SHOTS) await shot(page, { path: `${SHOTS}/${isMobile ? "celular" : "escritorio"}-1-sesion.png` });
  if (SHOTS && isMobile) {
    await view.locator("section[aria-label^='Bloque 1']").evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70));
    await shot(page, { path: `${SHOTS}/celular-1b-bloques.png` });
    await view.locator("section[aria-label^='Bloque 2']").evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70));
    await shot(page, { path: `${SHOTS}/celular-1c-bloque-2.png` });
  }
  // «Cómo se hace» abre el video
  await view.getByTestId("ejercicio").filter({ hasText: "Sentadilla con barra" }).getByText("Cómo se hace").click();
  await page.getByRole("link", { name: "Editar" }).click();
  await page.waitForURL((u) => !u.search.includes("vista"));
  await expect(page.getByTestId("vista-alumno")).toHaveCount(0);

  // Planificación: semana por semana y día por día
  await page.goto(`/panel/rutinas/${prog!.id}`);
  await page.getByRole("link", { name: "Vista alumno" }).click();
  await page.waitForURL(/vista=alumno/);
  await expect(page.getByTestId("vista-alumno")).toContainText("Piernas y pecho S1");
  await expect(page.getByTestId("bloque")).toHaveCount(0); // la grilla de edición no se ve
  await page.getByRole("listitem").filter({ hasText: "Jueves" }).click();
  await expect(page.getByTestId("vista-alumno")).toContainText("Espalda y piernas S1");
  await expect(page.getByTestId("vista-alumno").getByTestId("ejercicio").filter({ hasText: "Peso muerto con barra" })).toContainText("4 × 6");
  await page.getByRole("listitem").filter({ hasText: "Semana 2" }).click();
  await expect(page.getByTestId("vista-alumno")).toContainText("Piernas y pecho S2");
  await expect(page.getByTestId("vista-alumno").getByTestId("guia-intensidad")).toContainText("80%");
  if (SHOTS) await shot(page, { path: `${SHOTS}/${isMobile ? "celular" : "escritorio"}-2-planificacion.png` });

  // Copia de un alumno: aplica sus pesos del mes y muestra los kilos sugeridos
  const { data: ath } = await c.from("athletes").insert({ org_id: org, first_name: "Lucía", last_name: "Paz" }).select("id").single();
  const { error: e1 } = await c.rpc("assign_program", { p_program: prog!.id, p_athletes: [ath!.id], p_start: todayISO() });
  expect(e1).toBeNull();
  await admin.from("lift_records").insert({ org_id: org, athlete_id: ath!.id, month: `${todayISO().slice(0, 7)}-01`, lift: "sentadilla", weight_kg: 100, reps: 1 });
  const { data: copy } = await admin.from("workouts").select("id").eq("athlete_id", ath!.id).eq("name", "Piernas y pecho S1").single();
  await page.goto(`/panel/rutinas/sesion/${copy!.id}?vista=alumno`);
  const v2 = page.getByTestId("vista-alumno");
  await expect(v2).toContainText("Así la ve Lucía");
  await expect(v2.getByTestId("ejercicio").filter({ hasText: "Sentadilla con barra" }).getByTestId("peso-sugerido")).toContainText("kg para arrancar");
  if (SHOTS) await shot(page, { path: `${SHOTS}/${isMobile ? "celular" : "escritorio"}-3-copia-alumno.png` });
});
