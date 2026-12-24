"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/session";
import { isExpressType } from "@/lib/shared/express";

export type ExpressState = { error?: string; ok?: string } | undefined;

const refresh = () => {
  revalidatePath("/panel", "layout");
  revalidatePath("/app", "layout");
};

/** Crea una Rutina Express vacía y abre el editor de siempre. */
export async function createExpress(_: ExpressState, form: FormData): Promise<ExpressState> {
  const { supabase, org } = await requireStaff();
  const name = String(form.get("name") ?? "").trim().slice(0, 120);
  const type = form.get("type");
  if (!name) return { error: "Poné un nombre a la rutina." };
  if (!isExpressType(type)) return { error: "Elegí el tipo." };
  // Al final de su grupo: las de arranque van de 0 a 15.
  const { data: w, error } = await supabase.from("workouts").insert({ org_id: org.id, name, express: type, est_duration_min: 10, sort_order: 100 }).select("id").single();
  if (error || !w) return { error: "No pudimos crear la rutina." };
  refresh();
  redirect(`/panel/rutinas/sesion/${w.id}`);
}

/** Pasa una sesión suelta de la biblioteca a Rutinas Express. */
export async function addToExpress(_: ExpressState, form: FormData): Promise<ExpressState> {
  const type = form.get("type");
  const id = String(form.get("workout") ?? "");
  if (!id) return { error: "Elegí la sesión." };
  if (!isExpressType(type)) return { error: "Elegí el tipo." };
  const { supabase, org } = await requireStaff();
  const { data, error } = await supabase
    .from("workouts")
    .update({ express: type, sort_order: 100 })
    .eq("id", id)
    .eq("org_id", org.id)
    .is("program_id", null)
    .is("athlete_id", null)
    .select("name")
    .maybeSingle();
  if (error || !data) return { error: "No pudimos sumarla." };
  refresh();
  return { ok: `«${data.name}» ya está en Rutinas Express.` };
}

/** La saca de Rutinas Express: vuelve a Sesiones sueltas y el historial de los alumnos queda. */
export async function removeFromExpress(id: string) {
  const { supabase, org } = await requireStaff();
  await supabase.from("workouts").update({ express: null }).eq("id", id).eq("org_id", org.id);
  refresh();
}
