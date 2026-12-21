import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { admin, newCoach } from "../tests/db/helpers";
import { addDays, shiftMonth, todayISO } from "../src/lib/dates";

const PASSWORD = "clave-segura-123";
const SHOTS = process.env.SHOTS_DIR;

async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL(/\/panel/);
}

test("imagen del mes para WhatsApp: de la lista al alumno, cambiar el mensaje y bajarla", async ({ page }) => {
  test.setTimeout(90_000);
  // Mes cerrado: no depende del día en que corre la prueba.
  const month = shiftMonth(todayISO().slice(0, 7), -1);
  const first = `${month}-01`;
  const coach = await newCoach("Manu");
  const org = coach.orgId;
  const mk = (first_name: string) => coach.client.from("athletes").insert({ org_id: org, first_name, last_name: "Prueba", phone: "2235551234" }).select("id").single().then((r) => r.data!.id as string);
  const [ana, beto] = await Promise.all([mk("Ana"), mk("Beto")]);
  const { data: ex } = await admin.from("exercises").select("id").is("org_id", null).eq("name", "Press plano con barra").single();
  const { data: ws } = await admin.from("workouts").insert(["A", "B", "C"].map((l) => ({ org_id: org, athlete_id: ana, name: `Fuerza ${l}` }))).select("id");
  const { data: ses, error } = await admin
    .from("scheduled_workouts")
    .insert([
      { org_id: org, athlete_id: ana, workout_id: ws![0].id, date: addDays(first, 1), status: "done", duration_min: 60 },
      { org_id: org, athlete_id: ana, workout_id: ws![1].id, date: addDays(first, 8), status: "done", duration_min: 60 },
      { org_id: org, athlete_id: ana, workout_id: ws![2].id, date: addDays(first, 15), status: "skipped" },
    ])
    .select("id, date");
  expect(error).toBeNull();
  const by = [...ses!].sort((a, b) => a.date.localeCompare(b.date));
  const { error: e2 } = await admin.from("set_logs").insert(
    [40, 45].map((kg, i) => ({ org_id: org, athlete_id: ana, scheduled_id: by[i].id, exercise_id: ex!.id, set_number: 1, reps: 10, load_kg: kg, done: true, feel: "justo" })),
  );
  expect(e2).toBeNull();

  await login(page, coach.email);
  await page.goto("/panel/alumnos");
  await page.getByRole("link", { name: "Informes del mes" }).click();
  await page.waitForURL(/\/panel\/alumnos\/informes/);
  await page.goto(`/panel/alumnos/informes?mes=${month}`);
  const ready = page.getByTestId("informes-listos");
  await expect(ready).toContainText("Ana Prueba");
  await expect(ready).toContainText("2 sesiones");
  await expect(ready).not.toContainText("Beto");
  await page.getByText("Sin registros este mes").click();
  await expect(page.getByTestId("informes-vacios")).toContainText("Beto Prueba");

  await ready.getByRole("link", { name: /Ana Prueba/ }).click();
  await page.waitForURL(new RegExp(`${ana}/informe`));
  const box = page.getByRole("region", { name: "Imagen para WhatsApp" });
  const img = box.getByTestId("imagen-mes");
  await expect(img).toBeVisible();
  const note = box.getByLabel("Mensaje en la imagen");
  await expect(box.getByLabel("Logros en la imagen")).toHaveValue(/Subiste de 40 a 45 kg en press plano con barra\./);
  await expect(box.getByLabel("Pedidos en la imagen")).toHaveValue(/No saltear sesiones: faltó 1\./);
  await expect(note).toHaveValue(/Buen trabajo, Ana\./);

  // Cambiar el mensaje rehace la imagen y se ve igual en el informe completo.
  const before = await img.getAttribute("src");
  await note.fill("¡Gran mes, Ana!");
  await expect(img).not.toHaveAttribute("src", before!);
  await expect(page.locator("article.rp-sheet").getByLabel("Mensaje para el alumno")).toHaveValue("¡Gran mes, Ana!");

  // Los pedidos también se cambian, y se puede volver a lo sugerido.
  const asked = await img.getAttribute("src");
  await box.getByLabel("Pedidos en la imagen").fill("Dormir 8 horas");
  await expect(img).not.toHaveAttribute("src", asked!);
  await box.getByRole("button", { name: "Volver a los textos sugeridos" }).click();
  await expect(box.getByLabel("Pedidos en la imagen")).toHaveValue(/No saltear sesiones/);
  await expect(note).toHaveValue(/Buen trabajo, Ana\./);

  const [dl] = await Promise.all([page.waitForEvent("download"), box.getByRole("link", { name: "Descargar imagen" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^Tu mes - .* - Ana Prueba\.png$/);
  const png = readFileSync(await dl.path());
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBeGreaterThan(1200);
  if (SHOTS) await dl.saveAs(`${SHOTS}/imagen-prueba.png`);

  // Queda marcada como lista en la lista; Beto, sin registros, avisa antes de mandar.
  await page.goto(`/panel/alumnos/informes?mes=${month}`);
  await expect(ready.getByText("Listo")).toBeVisible();
  await page.goto(`/panel/alumnos/${beto}/informe?mes=${month}`);
  await expect(box).toContainText("no registró entrenamientos");

  // En el celular se comparte directo: el archivo tiene que estar listo en el mismo toque.
  await page.addInitScript(() => {
    Object.assign(navigator, {
      canShare: () => true,
      share: async (d: { files: File[] }) => void ((window as unknown as { shared: string }).shared = `${d.files[0].type} ${d.files[0].size > 50_000}`),
    });
  });
  await page.goto(`/panel/alumnos/${ana}/informe?mes=${month}`);
  await box.getByRole("button", { name: "Compartir imagen" }).click();
  expect(await page.evaluate(() => (window as unknown as { shared: string }).shared)).toBe("image/png true");
});
