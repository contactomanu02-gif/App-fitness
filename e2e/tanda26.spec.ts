import { test, expect, type Page } from "@playwright/test";
import { newCoach } from "../tests/db/helpers";
import { addDays, isoDow, mondayOf, shiftMonth, todayISO } from "../src/lib/dates";

const PASSWORD = "clave-segura-123";
const nextMonth = shiftMonth(todayISO().slice(0, 7), 1);
const first = `${nextMonth}-01`;
const WED = addDays(isoDow(first) === 1 ? first : addDays(mondayOf(first), 7), 2);
const shots = process.env.CAPTURAS_DIR;

async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/panel/);
}

test("rutinas: filtro por días de entrenamiento por semana", async ({ page }, info) => {
  test.setTimeout(120_000);
  const coach = await newCoach("coach-dias-filtro");
  const c = coach.client;
  const org = coach.orgId;
  // Planificaciones: 2 días, 4 días (la semana de descarga tiene 3: cuenta la semana con más días) y una vacía.
  const plan = async (name: string, weeks: number[][]) => {
    const { data: prog } = await c.from("programs").insert({ org_id: org, name }).select("id").single();
    const { data: block } = await c.from("program_blocks").insert({ program_id: prog!.id, org_id: org, name: "Bloque 1", weeks: Math.max(1, weeks.length) }).select("id").single();
    const rows = weeks.flatMap((days, i) =>
      days.map((d) => ({ org_id: org, program_id: prog!.id, block_id: block!.id, week_index: i + 1, day_index: d, name: `${name} S${i + 1} D${d}` })),
    );
    if (rows.length) await c.from("workouts").insert(rows);
  };
  await plan("Fuerza martes y jueves", [[2, 4], [2, 4]]);
  await plan("Pretemporada torso pierna", [[1, 2, 4, 5], [1, 2, 4]]);
  await plan("Plan en blanco", []);
  await c.from("workouts").insert({ org_id: org, name: "Activación suelta" });

  await login(page, coach.email);
  await page.goto("/panel/rutinas");
  await expect(page.getByRole("link", { name: /Fuerza martes y jueves/ })).toContainText("2 días por semana");
  await expect(page.getByRole("link", { name: /Pretemporada torso pierna/ })).toContainText("4 días por semana");
  // Solo ofrece cantidades que existen
  const dias = page.getByLabel("Días por semana");
  await expect(dias.locator("option")).toHaveText(["Días: todos", "2 días por semana", "4 días por semana"]);

  await dias.selectOption("4");
  await expect(page).toHaveURL(/dias=4/);
  await expect(page.getByTestId("resultados")).toHaveText("1 de 3 planificaciones");
  await expect(page.getByRole("link", { name: /Pretemporada torso pierna/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Fuerza martes y jueves/ })).toHaveCount(0);
  if (shots) await page.waitForTimeout(1200);
  if (shots && info.project.name === "celular") await page.screenshot({ path: `${shots}/1-filtro-dias-celular.png`, fullPage: true });
  if (shots && info.project.name === "escritorio") await page.screenshot({ path: `${shots}/2-filtro-dias-escritorio.png` });

  // Se combina con los otros filtros y se limpia
  await page.getByLabel("Buscar rutina").fill("fuerza");
  await page.getByLabel("Buscar rutina").press("Enter");
  await expect(page.getByText("Ninguna planificación con esos filtros")).toBeVisible();
  await page.getByRole("button", { name: "Limpiar" }).click();
  await expect(page).toHaveURL(/\/panel\/rutinas$/);
  await expect(page.getByLabel("Días por semana")).toHaveValue("");

  // Las sesiones sueltas no tienen días por semana: no se muestra y no se aplica
  await page.goto("/panel/rutinas?tab=sesiones&dias=4");
  await expect(page.getByLabel("Días por semana")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Activación suelta/ })).toBeVisible();
  await expect(page.getByTestId("resultados")).toHaveCount(0);

  // Calendario: al asignar un día, la planificación también se filtra por días
  await page.goto(`/panel/calendario?mes=${nextMonth}`);
  await page.locator(`[data-date="${WED}"] > button`).click({ position: { x: 12, y: 12 } });
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("tab", { name: "Planificación" }).click();
  await expect(sheet.getByRole("button", { name: /Fuerza martes y jueves/ })).toContainText("2 días por semana");
  await sheet.getByRole("button", { name: "Filtros" }).click();
  await sheet.getByLabel("Días por semana").selectOption("2");
  await expect(sheet.getByTestId("resultados-dia")).toHaveText("1 de 3");
  await expect(sheet.getByRole("button", { name: /Pretemporada torso pierna/ })).toHaveCount(0);
  if (shots) await page.waitForTimeout(800);
  if (shots && info.project.name === "celular") await page.screenshot({ path: `${shots}/3-calendario-asignar-celular.png` });
  // En sesiones no aparece
  await sheet.getByRole("tab", { name: "Sesión" }).click();
  await expect(sheet.getByLabel("Días por semana")).toHaveCount(0);
  await expect(sheet.getByTestId("resultados-dia")).toHaveText("1 sesión");
});
