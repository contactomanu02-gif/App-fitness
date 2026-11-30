import { expect, test, type Page } from "@playwright/test";
import { admin, newCoach } from "../tests/db/helpers";
import { addDays, mondayOf, todayISO } from "../src/lib/dates";

const SHOTS = process.env.SHOTS_DIR;

async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill("clave-segura-123");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/panel/);
}

async function shot(page: Page, name: string, project: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(800);
  await page.getByTestId("carga-semanal").screenshot({ path: `${SHOTS}/${name}-${project}.png` });
}

// Carga semanal: lo hecho, lo que viene y la descarga antes de cada torneo, con aviso si falta.
test("carga semanal en seguimiento y plan hacia competencias", async ({ page }, info) => {
  const coach = await newCoach("coach-carga");
  const org = coach.orgId;
  const { data: ath } = await coach.client.from("athletes").insert({ org_id: org, first_name: "Tomás", last_name: "Rey" }).select("id").single();
  const id = ath!.id as string;
  const { data: exs } = await admin.from("exercises").select("id").is("org_id", null).limit(6);

  // Sesiones con distinto % y series: carga (80 %, 4 series), descarga (65 %, 2 series), torneo (75 %, 2 series)
  const mk = async (name: string, pct: number, sets: number) => {
    const { data: w } = await admin.from("workouts").insert({ org_id: org, athlete_id: id, name, intensity_pct: pct }).select("id").single();
    await admin.from("workout_items").insert(exs!.map((e, i) => ({ org_id: org, workout_id: w!.id, exercise_id: e.id, sets, reps: "6", sort_order: i })));
    return w!.id as string;
  };
  // Cada sesión agendada tiene su propia copia de la sesión (como al asignar)
  const carga = ["Fuerza", 80, 4] as const;
  const suave = ["Fuerza liviana", 70, 3] as const;
  const descarga = ["Descarga", 65, 2] as const;
  const torneo = ["Semana de torneo", 75, 2] as const;
  type Kind = readonly [string, number, number];

  const today = todayISO();
  const mon = mondayOf(today);
  const rows: { date: string; w: Kind; status: string; session_rpe?: number; duration_min?: number }[] = [];
  const week = (k: number, w: Kind, status?: (d: string) => string) => {
    for (const off of [0, 2, 4]) {
      const date = addDays(mon, 7 * k + off);
      const st = status ? status(date) : date < today ? "done" : "planned";
      rows.push({ date, w, status: st, ...(st === "done" ? { session_rpe: 7, duration_min: 60 } : {}) });
    }
  };
  // Pasado: 2 semanas suaves, 3 de carga (una con una sesión salteada)
  week(-5, suave);
  week(-4, suave);
  week(-3, carga);
  week(-2, carga, (d) => (d === addDays(mon, -14 + 4) ? "skipped" : "done"));
  week(-1, carga);
  // Actual y lo que viene: carga, descarga, torneo (5 estrellas); después carga sin descarga antes del 2.º torneo (4 estrellas)
  week(0, carga);
  week(1, carga);
  week(2, descarga);
  week(3, torneo);
  for (const k of [4, 5, 6, 7]) week(k, carga);
  const ins = await admin.from("scheduled_workouts").insert(
    await Promise.all(
      rows.map(async ({ w, ...r }) => ({ session_rpe: null, duration_min: null, ...r, workout_id: await mk(...w), org_id: org, athlete_id: id })),
    ),
  );
  expect(ins.error).toBeNull();
  const evs = await admin.from("calendar_events").insert([
    { org_id: org, athlete_id: id, kind: "torneo", title: "Abierto del Sur", start_date: addDays(mon, 7 * 3 + 4), end_date: addDays(mon, 7 * 3 + 6), importance: 5 },
    { org_id: org, athlete_id: id, kind: "torneo", title: "Copa de Otoño", start_date: addDays(mon, 7 * 7 + 5), end_date: addDays(mon, 7 * 7 + 6), importance: 4 },
  ]);
  expect(evs.error).toBeNull();

  await login(page, coach.email);
  await page.goto(`/panel/alumnos/${id}/seguimiento`);
  const card = page.getByTestId("carga-semanal");
  await expect(card).toBeVisible();
  await expect(card.getByText("Carga semanal")).toBeVisible();
  // Solo falta la descarga antes de la Copa de Otoño
  await expect(card.getByText(/La semana antes de Copa de Otoño no baja la carga/)).toBeVisible();
  await expect(card.getByText(/Abierto del Sur no baja/)).toHaveCount(0);
  // Tabla: semana de carga hecha = 3 × 6 ejercicios × 4 series × 80 % = 57.6 → 58; con una salteada 38
  await card.getByText("Ver como tabla").click();
  const table = card.locator("table");
  const rowOf = (d: string) => table.locator("tr", { has: page.getByRole("cell", { name: d, exact: true }) });
  const dm = (s: string) => `${Number(s.slice(8))}/${Number(s.slice(5, 7))}`;
  await expect(rowOf(dm(addDays(mon, -7)))).toContainText("58");
  await expect(rowOf(dm(addDays(mon, -14)))).toContainText("38");
  await expect(rowOf(dm(addDays(mon, 21)))).toContainText("Abierto del Sur ★★★★★");
  await card.getByText("Ver como tabla").click();
  // Tooltip al pasar por la semana del torneo
  // Solo avisa la falta de descarga: volver a cargar después del torneo no es una subida
  await expect(card.getByText(/sube fuerte/)).toHaveCount(0);
  await page.mouse.move(0, 0);
  await shot(page, "1-seguimiento", info.project.name);
  // Detalle de la semana del torneo (tocando la barra)
  await card.getByRole("img").locator("rect[tabindex]").nth(6 + 3).focus();
  await expect(card.getByRole("status")).toContainText("Abierto del Sur");
  await shot(page, "3-detalle-torneo", info.project.name);
  await card.getByRole("img").locator("rect[tabindex]").nth(6 + 3).blur();

  await page.goto(`/panel/alumnos/${id}/competencias`);
  await expect(page.getByTestId("carga-semanal")).toBeVisible();
  await expect(page.getByTestId("carga-semanal").getByText(/Copa de Otoño no baja la carga/)).toBeVisible();
  await page.mouse.move(0, 0);
  await shot(page, "2-competencias", info.project.name);
});
