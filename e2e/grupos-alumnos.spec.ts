import { test, expect } from "@playwright/test";
import { admin, newCoach } from "../tests/db/helpers";

const PASSWORD = "clave-segura-123";
const SHOTS = process.env.SHOTS_DIR;
const SHOT_STYLE = "nav.fixed { position: static !important; } header.sticky { position: relative !important; }";

test("alumnos ordenados: grupos plegados arriba, sueltos y archivados al final", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  const coach = await newCoach("coach-grupos");
  const mk = (first_name: string, last_name: string, extra: Record<string, unknown> = {}) =>
    coach.client.from("athletes").insert({ org_id: coach.orgId, first_name, last_name, ...extra }).select("id").single().then((r) => r.data!.id as string);
  const [ana, bruno, carla, dario, eva, fede, gonza] = await Promise.all([
    mk("Ana", "Gómez", { level: "intermedio" }),
    mk("Bruno", "Díaz", { level: "avanzado" }),
    mk("Carla", "Pérez", { level: "principiante" }),
    mk("Darío", "López", { level: "intermedio" }),
    mk("Eva", "Martini", { level: "avanzado" }),
    mk("Fede", "Sosa", { level: "intermedio" }),
    mk("Gonza", "Ruiz", { status: "archived" }),
  ]);
  const { data: groups } = await coach.client
    .from("athlete_groups")
    .insert([{ org_id: coach.orgId, name: "Profesionales" }, { org_id: coach.orgId, name: "Juveniles" }])
    .select("id, name");
  const pro = groups!.find((g) => g.name === "Profesionales")!.id;
  const juv = groups!.find((g) => g.name === "Juveniles")!.id;
  await coach.client.from("group_members").insert([
    { group_id: pro, athlete_id: ana },
    { group_id: pro, athlete_id: bruno },
    { group_id: juv, athlete_id: carla },
    { group_id: juv, athlete_id: gonza },
  ]);

  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(coach.email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/panel/);
  await page.goto("/panel/alumnos");

  // Orden: grupos (por nombre), sin grupo, archivados
  const sections = await page.locator("section[aria-label], details[data-testid=archivados]").evaluateAll((els) =>
    els.map((e) => e.getAttribute("aria-label") ?? e.getAttribute("data-testid")),
  );
  expect(sections.slice(0, 3)).toEqual(["Grupos", "Alumnos sin grupo", "archivados"]);
  await expect(page.getByTestId("grupo")).toHaveCount(2);
  await expect(page.getByTestId("grupo").first()).toContainText("Juveniles");
  await expect(page.getByTestId("grupo").first()).toContainText("1 alumno"); // Gonza está archivado: no cuenta
  await expect(page.getByTestId("grupo").nth(1)).toContainText("2 alumnos");

  // Los grupos arrancan cerrados; los sueltos se ven
  await expect(page.getByRole("link", { name: /Ana Gómez/ })).toBeHidden();
  for (const n of ["Darío López", "Eva Martini", "Fede Sosa"]) await expect(page.getByRole("link", { name: new RegExp(n) })).toBeVisible();
  await expect(page.getByRole("link", { name: /Gonza Ruiz/ })).toBeHidden();
  if (SHOTS && isMobile) await page.waitForTimeout(900).then(() => page.screenshot({ path: `${SHOTS}/1-alumnos-cerrado.png`, fullPage: true, style: SHOT_STYLE }));

  // Tocar un grupo lo despliega
  await page.getByText("Profesionales").click();
  await expect(page.getByRole("link", { name: /Ana Gómez/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Bruno Díaz/ })).toBeVisible();
  await page.getByText("Archivados").click();
  await expect(page.getByRole("link", { name: /Gonza Ruiz/ })).toBeVisible();
  if (SHOTS && isMobile) await page.waitForTimeout(900).then(() => page.screenshot({ path: `${SHOTS}/2-grupo-abierto.png`, fullPage: true, style: SHOT_STYLE }));

  // Búsqueda sin tildes encuentra en grupos y archivados
  await page.getByLabel("Buscar alumnos").fill("perez");
  await page.getByLabel("Buscar alumnos").press("Enter");
  await expect(page.getByRole("link", { name: /Carla Pérez/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Fede Sosa/ })).toBeHidden();

  // Crear un grupo desde Alumnos y sumar a Darío y Eva
  await page.goto("/panel/alumnos");
  await page.getByText("Nuevo grupo").click();
  if (SHOTS && isMobile) await page.waitForTimeout(900).then(() => page.screenshot({ path: `${SHOTS}/3-nuevo-grupo.png`, style: SHOT_STYLE }));
  await page.getByLabel("Nombre del nuevo grupo").fill("Martes y jueves");
  await page.getByRole("button", { name: "Crear" }).click();
  await expect(page.getByRole("heading", { name: "Martes y jueves" })).toBeVisible();
  await page.getByLabel("Darío López").check();
  await page.getByLabel("Eva Martini").check();
  if (SHOTS && isMobile) await page.waitForTimeout(900).then(() => page.screenshot({ path: `${SHOTS}/4-elegir-alumnos.png`, fullPage: true, style: SHOT_STYLE }));
  await page.getByRole("button", { name: "Guardar grupo" }).click();
  await expect(page.getByText("Grupo guardado.")).toBeVisible();
  await page.getByRole("link", { name: "Alumnos" }).first().click();
  await expect(page).toHaveURL(/\/panel\/alumnos/);
  await expect(page.getByTestId("grupo")).toHaveCount(3);
  await expect(page.getByRole("link", { name: /Darío López/ })).toBeHidden();
  await expect(page.getByRole("link", { name: /Fede Sosa/ })).toBeVisible();

  // Guardar Juveniles no saca al archivado del grupo
  await page.goto(`/panel/grupos/${juv}`);
  await page.getByRole("button", { name: "Guardar grupo" }).click();
  await expect(page.getByText("Grupo guardado.")).toBeVisible();
  const { data: still } = await admin.from("group_members").select("athlete_id").eq("group_id", juv);
  expect(still!.map((m) => m.athlete_id).sort()).toEqual([carla, gonza].sort());

  // /panel/grupos lleva a Alumnos
  await page.goto("/panel/grupos");
  await expect(page).toHaveURL(/\/panel\/alumnos/);
  if (SHOTS && isMobile) {
    await page.getByText("Profesionales").click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/5-final.png`, fullPage: true, style: SHOT_STYLE });
  }
});
