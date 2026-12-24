import { expect, test, type Page } from "@playwright/test";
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

// Elementos que se salen de la pantalla hacia los costados (fuera de una zona con
// desplazamiento propio, como una tabla o una fila de botones que se corre con el dedo).
async function overflowing(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const scrolls = (el: Element) => {
      const o = getComputedStyle(el).overflowX;
      return o === "auto" || o === "scroll" || o === "hidden" || o === "clip";
    };
    const bad: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right <= vw + 1 && r.left >= -1) continue;
      const cs = getComputedStyle(el);
      if (cs.position === "fixed" || cs.visibility === "hidden") continue;
      let p = el.parentElement;
      let clipped = false;
      while (p && p !== document.body && p !== document.documentElement) {
        if (scrolls(p)) { clipped = true; break; }
        p = p.parentElement;
      }
      if (clipped) continue;
      const tag = el.tagName.toLowerCase();
      const cls = (el.getAttribute("class") ?? "").slice(0, 90);
      const txt = (el.textContent ?? "").trim().slice(0, 40);
      bad.push(`${tag}.${cls} [${Math.round(r.left)}→${Math.round(r.right)} de ${vw}] «${txt}»`);
    }
    // Solo el elemento más externo de cada desborde
    return bad.slice(0, 6);
  });
}

const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

// Recorre todas las pantallas a las que se llega con un enlace y revisa que nada se salga.
async function crawl(page: Page, seeds: string[], prefix: RegExp, label: string) {
  const seen = new Set<string>();
  const queue = [...seeds];
  const problems: string[] = [];
  let n = 0;
  while (queue.length && n < 60) {
    const url = queue.shift()!;
    const key = url.replace(ID, ":id").replace(/\?.*$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    n++;
    await page.goto(url);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(250);
    const bad = await overflowing(page);
    if (bad.length) problems.push(`${label} ${url}\n   ${bad.join("\n   ")}`);
    if (SHOTS && bad.length) await page.screenshot({ path: `${SHOTS}/desborde-${label}-${n}.png`, fullPage: false });
    const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href") ?? ""));
    for (const h of hrefs) {
      if (!h.startsWith("/") || !prefix.test(h)) continue;
      if (/informe|\.pdf|salir/.test(h)) continue;
      queue.push(h.replace(/#.*$/, ""));
    }
  }
  return { problems, visited: [...seen] };
}

test("ninguna pantalla se corre hacia los costados en el celular", async ({ page, browser, isMobile }) => {
  test.skip(!isMobile, "solo celular");
  test.setTimeout(400_000);
  const today = todayISO();
  const coach = await newCoach("coach-desborde");
  const org = coach.orgId;
  const { data: golf } = await admin.from("sports").select("id").eq("slug", "golf").is("org_id", null).single();
  const email = `desborde-${Math.random().toString(36).slice(2, 8)}@test.local`;
  // Nombre largo a propósito: es lo que más fácil rompe el ancho
  const { data: ath } = await coach.client
    .from("athletes")
    .insert({ org_id: org, first_name: "Maximiliano Augusto", last_name: "Oliva Fernández", email, sport_id: golf!.id, level: "elite", birth_date: "1999-08-24", training_days: ["lun", "mie", "vie"] })
    .select("id")
    .single();
  const id = ath!.id as string;
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: id });
  await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const st = anon();
  await st.auth.signInWithPassword({ email, password: PASSWORD });
  await st.rpc("accept_invitation", { p_token: token });

  const { data: exs } = await admin.from("exercises").select("id, name").is("org_id", null).limit(8);
  const { data: prog } = await coach.client.from("programs").insert({ org_id: org, name: "Pretemporada velocidad de palo 8 semanas" }).select("id").single();
  const { data: w } = await coach.client.from("workouts").insert({ org_id: org, name: "Peso muerto y polea al pecho con activación y velocidad de palo" }).select("id").single();
  await coach.client.rpc("save_workout", {
    p_workout: w!.id,
    p_data: {
      name: "Peso muerto y polea al pecho con activación y velocidad de palo",
      items: exs!.map((e, i) => ({ exercise_id: e.id, group_label: "ABC"[Math.floor(i / 3)], sets: "4", reps: "6" })),
    },
  });
  const { data: block } = await coach.client.from("program_blocks").insert({ program_id: prog!.id, org_id: org, name: "Bloque 1", weeks: 1 }).select("id").single();
  await coach.client.from("workouts").update({ program_id: prog!.id, block_id: block!.id, week_index: 1, day_index: 1 }).eq("id", w!.id);
  const { error: eProg } = await coach.client.rpc("assign_program", { p_program: prog!.id, p_athletes: [id], p_start: addDays(today, 1) });
  expect(eProg).toBeNull();
  const { data: w2 } = await coach.client.from("workouts").insert({ org_id: org, name: "Sentadilla y press banca" }).select("id").single();
  await coach.client.rpc("save_workout", { p_workout: w2!.id, p_data: { name: "Sentadilla y press banca", items: exs!.slice(0, 4).map((e) => ({ exercise_id: e.id, group_label: "A", sets: "3", reps: "8" })) } });
  await coach.client.rpc("assign_workout", { p_workout: w2!.id, p_athletes: [id], p_start: mondayOf(today), p_weekdays: [isoDow(today)], p_weeks: 2 });
  await coach.client.from("calendar_events").insert({ org_id: org, athlete_id: id, kind: "torneo", title: "Abierto del Club de Campo Internacional", start_date: addDays(today, 10), end_date: addDays(today, 12) });
  const { data: mt } = await admin.from("max_tests").insert({ org_id: org, athlete_id: id, tested_on: today }).select("id").single();
  await admin.from("max_test_results").insert(exs!.slice(0, 3).map((e) => ({ org_id: org, test_id: mt!.id, athlete_id: id, exercise_id: e.id, weight_kg: 100, reps: 5, est_max_kg: 112.5 })));

  // ---- Entrenador
  await login(page, coach.email);
  const coachRun = await crawl(
    page,
    ["/panel", "/panel/alumnos", `/panel/alumnos/${id}`, "/panel/rutinas", `/panel/rutinas/${prog!.id}`, `/panel/rutinas/sesion/${w!.id}`, "/panel/ejercicios", "/panel/calendario", "/panel/grupos", "/panel/express", "/panel/claude", "/cuenta"],
    /^\/(panel|cuenta)/,
    "entrenador",
  );

  if (SHOTS) {
    await page.goto(`/panel/alumnos/${id}`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/ficha-${test.info().project.name}.png`, fullPage: true });
  }

  // ---- Alumno
  const ctx = await browser.newContext({ ...test.info().project.use });
  const sp = await ctx.newPage();
  await login(sp, email);
  const athRun = await crawl(sp, ["/app", "/app/express", "/app/calendario", "/app/progreso", "/app/perfil"], /^\/app/, "alumno");
  await ctx.close();

  console.log(`Pantallas revisadas: ${coachRun.visited.length + athRun.visited.length}`);
  expect([...coachRun.problems, ...athRun.problems], "pantallas que se corren hacia los costados").toEqual([]);

  // ---- El zoom queda fijo
  const meta = await page.locator('meta[name="viewport"]').getAttribute("content");
  expect(meta).toContain("maximum-scale=1");
  expect(meta).toContain("user-scalable=no");
});
