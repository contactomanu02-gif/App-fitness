import { describe, it, expect, beforeAll } from "vitest";
import { admin, anon, newCoach } from "./helpers";

type Coach = Awaited<ReturnType<typeof newCoach>>;

// Test de máximos: lo carga el entrenador, el alumno solo lo lee (para sus kilos sugeridos).
describe("test de máximos (1RM)", () => {
  let a: Coach;
  let b: Coach;
  let athleteId: string;
  let st: ReturnType<typeof anon>;
  let squat: string;
  let bench: string;

  beforeAll(async () => {
    a = await newCoach("max-a");
    b = await newCoach("max-b");
    const email = `max-${Math.random().toString(36).slice(2, 8)}@test.local`;
    const { data: ath } = await a.client.from("athletes").insert({ org_id: a.orgId, first_name: "Juli", email }).select("id").single();
    athleteId = ath!.id;
    const { data: token } = await a.client.rpc("create_invitation", { p_athlete: athleteId });
    await admin.auth.admin.createUser({ email, password: "clave-segura-123", email_confirm: true });
    st = anon();
    await st.auth.signInWithPassword({ email, password: "clave-segura-123" });
    await st.rpc("accept_invitation", { p_token: token });
    const { data: ex } = await admin.from("exercises").select("id, name").is("org_id", null).in("name", ["Sentadilla con barra", "Press plano con barra"]);
    squat = ex!.find((e) => e.name === "Sentadilla con barra")!.id;
    bench = ex!.find((e) => e.name === "Press plano con barra")!.id;
  });

  it("guarda el test y calcula el máximo en la base (igual que la app)", async () => {
    const { data: id, error } = await a.client.rpc("save_max_test", {
      p_test: null as unknown as string,
      p_athlete: athleteId,
      p_date: "2026-11-30",
      p_notes: "Primer test",
      p_results: [
        { exercise_id: squat, weight_kg: 100, reps: 5 },
        { exercise_id: bench, weight_kg: 70, reps: 1 },
      ],
    });
    expect(error).toBeNull();
    const { data: res } = await a.client.from("max_test_results").select("exercise_id, est_max_kg").eq("test_id", id!);
    const byEx = Object.fromEntries(res!.map((r) => [r.exercise_id, Number(r.est_max_kg)]));
    expect(byEx[squat]).toBe(116.6);
    expect(byEx[bench]).toBe(70);

    // Editar reemplaza los resultados
    const again = await a.client.rpc("save_max_test", { p_test: id!, p_athlete: athleteId, p_date: "2026-11-30", p_notes: "", p_results: [{ exercise_id: squat, weight_kg: 110, reps: 1 }] });
    expect(again.error).toBeNull();
    expect((await a.client.from("max_test_results").select("est_max_kg").eq("test_id", id!)).data).toEqual([{ est_max_kg: 110 }]);
  });

  it("el alumno lo lee pero no lo puede cambiar; otro entrenador no lo ve", async () => {
    const mine = await st.from("max_test_results").select("est_max_kg, max_tests(tested_on)");
    expect(mine.data).toHaveLength(1);
    expect((mine.data![0].max_tests as unknown as { tested_on: string }).tested_on).toBe("2026-11-30");
    const hack = await st.rpc("save_max_test", { p_test: null as unknown as string, p_athlete: athleteId, p_date: "2026-11-30", p_notes: "", p_results: [{ exercise_id: squat, weight_kg: 300, reps: 1 }] });
    expect(hack.error).not.toBeNull();
    await st.from("max_test_results").update({ est_max_kg: 300 }).eq("athlete_id", athleteId);
    await st.from("max_tests").delete().eq("athlete_id", athleteId);
    expect((await a.client.from("max_test_results").select("est_max_kg").eq("athlete_id", athleteId)).data).toEqual([{ est_max_kg: 110 }]);

    expect((await b.client.from("max_tests").select("id")).data).toEqual([]);
    expect((await b.client.from("max_test_results").select("id")).data).toEqual([]);
    const other = await b.client.rpc("save_max_test", { p_test: null as unknown as string, p_athlete: athleteId, p_date: "2026-11-30", p_notes: "", p_results: [{ exercise_id: squat, weight_kg: 50, reps: 1 }] });
    expect(other.error).not.toBeNull();
  });

  it("rechaza datos fuera de rango y ejercicios de otro espacio", async () => {
    const call = (results: unknown[], date = "2026-11-30") =>
      a.client.rpc("save_max_test", { p_test: null as unknown as string, p_athlete: athleteId, p_date: date, p_notes: "", p_results: results as never });
    expect((await call([])).error).not.toBeNull();
    expect((await call([{ exercise_id: squat, weight_kg: 100, reps: 15 }])).error).not.toBeNull();
    expect((await call([{ exercise_id: squat, weight_kg: 0, reps: 1 }])).error).not.toBeNull();
    expect((await call([{ exercise_id: squat, weight_kg: 100, reps: 1 }], "2030-01-01")).error).not.toBeNull();
    const { data: own } = await b.client.from("exercises").insert({ org_id: b.orgId, name: "Ejercicio propio de B", category: "fuerza" }).select("id").single();
    expect((await call([{ exercise_id: own!.id, weight_kg: 50, reps: 1 }])).error).not.toBeNull();
    // Ninguno de los fallidos quedó guardado
    expect((await a.client.from("max_tests").select("id").eq("athlete_id", athleteId)).data).toHaveLength(1);
  });
});
