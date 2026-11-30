import { describe, it, expect, beforeAll } from "vitest";
import { admin, newCoach } from "./helpers";

type Coach = Awaited<ReturnType<typeof newCoach>>;

/**
 * Entrada en calor según la sesión (Manu, 30/11): sentadillas y estocadas sin peso
 * solo en full body o tren inferior; las de tren superior llevan calor de tren superior.
 */
describe("entrada en calor de tren superior", () => {
  let a: Coach;
  const ex: Record<string, string> = {};

  beforeAll(async () => {
    a = await newCoach("calor");
    const names = ["Sentadilla sin peso", "Estocada frontal", "Estocada lateral", "Rotación de cadera 90/90",
      "Press plano con barra", "Polea al pecho", "Face pull", "Sentadilla con barra", "Leñador en polea (de abajo hacia arriba)"];
    const { data } = await admin.from("exercises").select("id, name").is("org_id", null).in("name", names);
    for (const r of data ?? []) ex[r.name] = r.id;
  });

  async function session(name: string, main: string[]) {
    const { data: w } = await a.client.from("workouts").insert({ org_id: a.orgId, name }).select("id").single();
    const items = [
      { exercise_id: ex["Sentadilla sin peso"], group_label: "B", sets: "2", reps: "12", notes: "sin peso" },
      { exercise_id: ex["Estocada frontal"], group_label: "B", sets: "2", reps: "8 c/pierna", notes: "sin peso" },
      { exercise_id: ex["Estocada lateral"], group_label: "B", sets: "2", reps: "8 c/lado", notes: "sin peso" },
      { exercise_id: ex["Rotación de cadera 90/90"], group_label: "B", sets: "2", reps: "6 c/lado" },
      ...main.map((n) => ({ exercise_id: ex[n], group_label: "C", sets: "3", reps: "8" })),
    ];
    const { error } = await a.client.rpc("save_workout", { p_workout: w!.id, p_data: { name, items } });
    expect(error).toBeNull();
    return w!.id as string;
  }

  const warmup = async (id: string) =>
    ((await admin.from("workout_items").select("group_label, reps, notes, exercises(name)").eq("workout_id", id).eq("group_label", "B").order("sort_order")).data ?? [])
      .map((r) => `${(r.exercises as unknown as { name: string }).name} ${r.reps}${r.notes ? ` (${r.notes})` : ""}`);

  it("cambia la entrada en calor de una sesión de tren superior y deja igual la de piernas", async () => {
    const torso = await session("Torso", ["Press plano con barra", "Polea al pecho", "Leñador en polea (de abajo hacia arriba)"]);
    const full = await session("Full", ["Sentadilla con barra", "Press plano con barra", "Face pull"]);
    expect((await admin.rpc("adapt_warmup", { p_workout: torso })).data).toBe(true);
    expect((await admin.rpc("adapt_warmup", { p_workout: full })).data).toBe(false);
    expect(await warmup(torso)).toEqual([
      "Dislocaciones de hombro con palo 10",
      "Activación escapular en pared 10",
      "Rotadores externos con banda 12 c/lado",
      "Libro abierto (open book) 6 c/lado",
    ]);
    expect((await warmup(full))[0]).toBe("Sentadilla sin peso 12 (sin peso)");
    // Volver a correrlo no cambia nada.
    expect((await admin.rpc("adapt_warmup", { p_workout: torso })).data).toBe(false);
  });

  it("no toca una sesión que el alumno ya entrenó", async () => {
    const torso = await session("Torso hecho", ["Press plano con barra", "Polea al pecho", "Face pull"]);
    const { data: ath } = await a.client.from("athletes").insert({ org_id: a.orgId, first_name: "Calor" }).select("id").single();
    await admin.from("workouts").update({ athlete_id: ath!.id }).eq("id", torso);
    await admin.from("scheduled_workouts").insert({ org_id: a.orgId, athlete_id: ath!.id, workout_id: torso, date: "2026-11-30", status: "done" });
    expect((await admin.rpc("adapt_warmup", { p_workout: torso })).data).toBe(false);
    expect((await warmup(torso))[0]).toBe("Sentadilla sin peso 12 (sin peso)");
  });

  it("la app no puede llamarla", async () => {
    const torso = await session("Torso app", ["Press plano con barra", "Polea al pecho", "Face pull"]);
    expect((await a.client.rpc("adapt_warmup", { p_workout: torso })).error).not.toBeNull();
  });
});
