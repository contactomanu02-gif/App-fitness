import { test, expect } from "@playwright/test";
import { admin, newCoach } from "../tests/db/helpers";
import { mondayOf, todayISO } from "../src/lib/dates";

const PASSWORD = "clave-segura-123";
const SHOTS = process.env.SHOTS_DIR;
const SHOT_STYLE = "nav.fixed { position: static !important; } header.sticky { position: relative !important; }";

// Manu 2026-12-16: el «Cumplimiento semanal» del inicio cuenta solo al grupo «Online».
test("cumplimiento semanal del panel: solo el grupo Online (sin ese grupo, todos)", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  const coach = await newCoach("coach-online");
  const org = coach.orgId;
  const mk = (first_name: string, last_name: string) =>
    coach.client.from("athletes").insert({ org_id: org, first_name, last_name }).select("id").single().then((r) => r.data!.id as string);
  const [ana, bruno] = await Promise.all([mk("Ana", "Online"), mk("Bruno", "Presencial")]);
  const wk = (athlete_id: string) =>
    admin.from("workouts").insert({ org_id: org, athlete_id, name: "Fuerza A" }).select("id").single().then((r) => r.data!.id as string);
  const [wAna, wBruno] = await Promise.all([wk(ana), wk(bruno)]);
  const monday = mondayOf(todayISO());
  // Ana (online) la hizo; Bruno (presencial) no pudo.
  const { error } = await admin.from("scheduled_workouts").insert([
    { org_id: org, athlete_id: ana, workout_id: wAna, date: monday, status: "done" },
    { org_id: org, athlete_id: bruno, workout_id: wBruno, date: monday, status: "skipped" },
  ]);
  expect(error).toBeNull();

  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(coach.email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/panel/);

  // Sin grupo Online: cuenta a todos (1 de 2).
  const nums = page.getByTestId("numeros-panel");
  await expect(nums).toContainText("50%");
  await expect(nums).toContainText(/Cumplimiento semanal(?! ·)/);

  // Con grupo Online: solo Ana (1 de 1).
  const { data: g } = await coach.client.from("athlete_groups").insert({ org_id: org, name: "Online" }).select("id").single();
  await coach.client.from("group_members").insert({ group_id: g!.id, athlete_id: ana });
  await page.reload();
  await expect(nums).toContainText("100%");
  await expect(nums).toContainText("Cumplimiento semanal · Online");
  await expect(nums).not.toContainText("50%");
  if (SHOTS && isMobile) await page.waitForTimeout(900).then(() => page.screenshot({ path: `${SHOTS}/cumplimiento-online.png`, style: SHOT_STYLE }));
});
