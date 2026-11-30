"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/session";
import { parseMaxTestForm } from "@/lib/max-test";

export type MaxTestState = { error?: string } | undefined;

export async function saveMaxTest(athleteId: string, testId: string | null, _: MaxTestState, form: FormData): Promise<MaxTestState> {
  const { supabase } = await requireStaff();
  const parsed = parseMaxTestForm(form);
  if ("error" in parsed) return { error: parsed.error };
  const { data: id, error } = await supabase.rpc("save_max_test", {
    p_test: testId as string,
    p_athlete: athleteId,
    p_date: parsed.date,
    p_notes: parsed.notes,
    p_results: parsed.items,
  });
  if (error || !id) return { error: error?.message.includes("invalid_date") ? "Revisá la fecha del test." : "No pudimos guardar el test. Probá de nuevo." };
  // Cambian los kilos sugeridos en las sesiones del alumno y en la vista alumno.
  revalidatePath(`/panel/alumnos/${athleteId}`, "layout");
  revalidatePath("/app", "layout");
  redirect(`/panel/alumnos/${athleteId}/maximos?guardado=1`);
}

export async function deleteMaxTest(athleteId: string, testId: string) {
  const { supabase } = await requireStaff();
  await supabase.from("max_tests").delete().eq("id", testId).eq("athlete_id", athleteId);
  revalidatePath(`/panel/alumnos/${athleteId}`, "layout");
  revalidatePath("/app", "layout");
  redirect(`/panel/alumnos/${athleteId}/maximos`);
}
