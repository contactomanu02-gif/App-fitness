"use server";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/session";
import { isValidMonth } from "@/lib/dates";
import { parseLiftForm } from "@/lib/progress";

const refresh = () => {
  revalidatePath("/panel", "layout");
  revalidatePath("/app", "layout");
};

export type LiftsState = { error?: string; ok?: number } | undefined;

export async function saveAthleteLifts(athleteId: string, _: LiftsState, form: FormData): Promise<LiftsState> {
  const { supabase, org, user } = await requireStaff();
  const month = String(form.get("month") ?? "");
  if (!isValidMonth(month)) return { error: "Elegí el mes" };
  const parsed = parseLiftForm(Object.fromEntries(form));
  if ("error" in parsed) return { error: parsed.error };
  const { error } = await supabase
    .from("lift_records")
    .upsert(
      parsed.items.map((i) => ({ ...i, org_id: org.id, athlete_id: athleteId, month: `${month}-01`, created_by: user.id })),
      { onConflict: "athlete_id,month,lift" },
    );
  if (error) return { error: "No pudimos guardar los pesos." };
  refresh();
  return { ok: Date.now() };
}

export async function deleteLiftMonth(athleteId: string, month: string) {
  const { supabase } = await requireStaff();
  if (!isValidMonth(month)) return;
  await supabase.from("lift_records").delete().eq("athlete_id", athleteId).eq("month", `${month}-01`);
  refresh();
}
