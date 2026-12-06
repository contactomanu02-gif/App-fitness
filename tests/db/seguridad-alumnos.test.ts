import { describe, it, expect, beforeAll } from "vitest";
import { admin, anon, env, newCoach, url } from "./helpers";

// Revisión de seguridad 06/12: cada alumno ve SOLO lo suyo, en TODAS las tablas.
// La lista de tablas se pide a la base (no está escrita a mano): si mañana se agrega
// una tabla nueva, esta prueba la revisa sola.

type Coach = Awaited<ReturnType<typeof newCoach>>;
type Athlete = { id: string; userId: string; c: ReturnType<typeof anon> };

async function newAthlete(coach: Coach, name: string): Promise<Athlete> {
  const email = `seg-${name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const { data: ath, error } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: name, email }).select("id").single();
  if (error) throw error;
  const { data: token } = await coach.client.rpc("create_invitation", { p_athlete: ath!.id });
  const { data: u } = await admin.auth.admin.createUser({ email, password: "clave-segura-123", email_confirm: true });
  const c = anon();
  await c.auth.signInWithPassword({ email, password: "clave-segura-123" });
  const { error: e2 } = await c.rpc("accept_invitation", { p_token: token });
  if (e2) throw e2;
  return { id: ath!.id, userId: u.user!.id, c };
}

// Datos de todo tipo para un alumno: notas privadas, lesión, competencia, sesiones con
// series y cierre con dolor (alertas), test de máximos, evaluación y TPI.
async function seed(coach: Coach, a: Athlete, exerciseId: string) {
  const s = coach.client;
  const ok = (r: { error: unknown }, what: string) => expect(r.error, what).toBeNull();
  ok(await s.from("athlete_private_notes").insert({ athlete_id: a.id, org_id: coach.orgId, notes: "Nota privada del entrenador" }), "notas");
  ok(await s.from("injuries").insert({ org_id: coach.orgId, athlete_id: a.id, body_area: "Hombro" }), "lesión");
  ok(await s.from("calendar_events").insert({ org_id: coach.orgId, athlete_id: a.id, kind: "torneo", title: "Torneo", start_date: "2026-12-20", end_date: "2026-12-20" }), "torneo");
  ok(await s.from("max_tests").insert({ org_id: coach.orgId, athlete_id: a.id, notes: "molestia leve" }), "máximos");
  ok(await s.from("assessments").insert({ org_id: coach.orgId, athlete_id: a.id }), "evaluación");
  ok(await s.from("tpi_screens").insert({ org_id: coach.orgId, athlete_id: a.id }), "tpi");
  const { data: w } = await s.from("workouts").insert({ org_id: coach.orgId, name: "Fuerza" }).select("id").single();
  ok(await s.rpc("save_workout", { p_workout: w!.id, p_data: { name: "Fuerza", items: [{ exercise_id: exerciseId, sets: "3", reps: "8" }] } }), "sesión");
  ok(await s.rpc("assign_workout", { p_workout: w!.id, p_athletes: [a.id], p_start: "2026-12-01", p_weekdays: [2], p_weeks: 1 }), "asignar");
  const { data: sched } = await a.c.from("scheduled_workouts").select("id, workout_id").limit(1).single();
  const { data: item } = await a.c.from("workout_items").select("id").eq("workout_id", sched!.workout_id).limit(1).single();
  ok(await a.c.rpc("log_set", { p_scheduled: sched!.id, p_item: item!.id, p_set: 1, p_reps: 8, p_load: 40, p_done: true }), "serie");
  ok(
    await a.c.rpc("finish_session", { p_scheduled: sched!.id, p_status: "done", p_duration: 50, p_rpe: 9, p_comment: "Pesado", p_pain: true, p_pain_area: "Lumbar", p_pain_level: 6 }),
    "cierre",
  );
}

async function publicTables(): Promise<string[]> {
  const res = await fetch(`${url}/rest/v1/`, { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } });
  const spec = (await res.json()) as { definitions?: Record<string, unknown>; paths: Record<string, unknown> };
  return Object.keys(spec.paths)
    .filter((p) => p !== "/" && !p.startsWith("/rpc/"))
    .map((p) => p.slice(1))
    .sort();
}

describe("seguridad: cada alumno ve solo sus datos", () => {
  let a: Coach;
  let b: Coach;
  let ana: Athlete; // alumna de A
  let beto: Athlete; // otro alumno del mismo entrenador A
  let caro: Athlete; // alumna de otro entrenador (B)
  let tables: string[];

  beforeAll(async () => {
    a = await newCoach("seg-a");
    b = await newCoach("seg-b");
    ana = await newAthlete(a, "Ana");
    beto = await newAthlete(a, "Beto");
    caro = await newAthlete(b, "Caro");
    const { data: ex } = await a.client.from("exercises").select("id").is("org_id", null).limit(1).single();
    await seed(a, ana, ex!.id);
    await seed(a, beto, ex!.id);
    await seed(b, caro, ex!.id);
    // Una plantilla de la biblioteca del entrenador (sin alumno): los alumnos no la ven.
    await a.client.from("programs").insert({ org_id: a.orgId, name: "Plantilla privada" });
    tables = await publicTables();
  }, 60_000);

  it("la lista de tablas se obtuvo de la base", () => {
    expect(tables.length).toBeGreaterThan(30);
    expect(tables).toContain("athletes");
    expect(tables).toContain("athlete_private_notes");
  });

  it("en ninguna tabla un alumno ve filas de otro alumno o de otro entrenador", async () => {
    const problems: string[] = [];
    for (const t of tables) {
      const { data, error } = await ana.c.from(t).select("*").limit(1000);
      if (error) continue; // sin permiso de lectura: no ve nada
      for (const row of (data ?? []) as Record<string, unknown>[]) {
        if ("athlete_id" in row && row.athlete_id !== null && row.athlete_id !== ana.id) problems.push(`${t}: ve al alumno ${row.athlete_id}`);
        if ("org_id" in row && row.org_id !== null && row.org_id !== a.orgId) problems.push(`${t}: ve otra organización`);
        if ("user_id" in row && row.user_id !== null && row.user_id !== ana.userId) problems.push(`${t}: ve otro usuario`);
        if (t === "profiles" && row.id !== ana.userId && row.id !== a.id) problems.push(`profiles: ve el perfil de ${row.id}`);
        if (t === "athletes" && row.id !== ana.id) problems.push(`athletes: ve la ficha ${row.id}`);
        if (t === "programs" && row.athlete_id === null) problems.push("programs: ve plantillas del entrenador");
      }
    }
    expect(problems).toEqual([]);
  });

  it("la prueba no es en vano: el entrenador sí ve los datos de sus dos alumnos", async () => {
    for (const t of ["athlete_private_notes", "injuries", "calendar_events", "max_tests", "scheduled_workouts", "set_logs", "alerts"] as const) {
      const { data } = await a.client.from(t).select("athlete_id").in("athlete_id", [ana.id, beto.id]);
      expect(new Set((data ?? []).map((r) => r.athlete_id)).size, t).toBe(2);
    }
    // y el alumno ve lo suyo
    const { data: mine } = await ana.c.from("scheduled_workouts").select("id");
    expect(mine!.length).toBeGreaterThan(0);
  });

  it("solo lectura donde corresponde: el alumno no modifica ni borra datos de otro", async () => {
    const { data: upd } = await ana.c.from("athletes").update({ first_name: "X" }).eq("id", beto.id).select();
    expect(upd ?? []).toEqual([]);
    const { data: del } = await ana.c.from("injuries").delete().eq("athlete_id", beto.id).select();
    expect(del ?? []).toEqual([]);
    const { error } = await ana.c.from("calendar_events").insert({ org_id: a.orgId, athlete_id: beto.id, kind: "torneo", title: "x", start_date: "2026-12-21", end_date: "2026-12-21" });
    expect(error).not.toBeNull();
  });

  it("notas privadas: el alumno no las ve, ni siquiera las suyas", async () => {
    const { data } = await ana.c.from("athlete_private_notes").select("*");
    expect(data ?? []).toEqual([]);
    const { data: me } = await ana.c.from("athletes").select("notes").eq("id", ana.id).single();
    expect(me!.notes).toBeNull();
    const { error } = await ana.c.from("athlete_private_notes").insert({ athlete_id: ana.id, org_id: a.orgId, notes: "hola" });
    expect(error).not.toBeNull();
    // otro entrenador tampoco
    const { data: other } = await b.client.from("athlete_private_notes").select("*").eq("athlete_id", ana.id);
    expect(other).toEqual([]);
    // ni puede colgarle una nota a un alumno ajeno
    const { error: e2 } = await b.client.from("athlete_private_notes").insert({ athlete_id: beto.id, org_id: b.orgId, notes: "x" });
    expect(e2).not.toBeNull();
  });

  it("notas privadas: si algo escribe la columna vieja, la nota pasa a la tabla privada", async () => {
    const { data: ath } = await a.client.from("athletes").insert({ org_id: a.orgId, first_name: "Vieja", notes: "Nota con la app anterior" }).select("id, notes").single();
    expect(ath!.notes).toBeNull();
    const { data: n } = await a.client.from("athlete_private_notes").select("notes").eq("athlete_id", ath!.id).single();
    expect(n!.notes).toBe("Nota con la app anterior");
    await a.client.from("athletes").update({ notes: "Cambiada" }).eq("id", ath!.id);
    const { data: n2 } = await a.client.from("athlete_private_notes").select("notes").eq("athlete_id", ath!.id).single();
    expect(n2!.notes).toBe("Cambiada");
  });
});
