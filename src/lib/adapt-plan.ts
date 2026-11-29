import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { addDays, mondayOf, todayISO } from "@/lib/dates";
import { PHASES, adaptWeeks, buildPlan } from "@/lib/peaking";
import { blockedDays, proposeMoves } from "@/lib/tournament-fit";
import { DURING_TEMPLATE, duringDays } from "@/lib/tournament";

export const PLAN_WEEKS = 12;

/**
 * Sesiones pensadas para un torneo (las del modo torneo y las «Durante el torneo» que agrega la app):
 * no se mueven ni se les cambia el % o las series.
 */
export async function kitWorkoutIds(supabase: SupabaseClient<Database>, athleteId: string): Promise<Set<string>> {
  const [{ data }, { data: auto }] = await Promise.all([
    supabase.from("competition_kits").select("workout_ids").eq("athlete_id", athleteId),
    supabase.from("scheduled_workouts").select("workout_id").eq("athlete_id", athleteId).not("auto_event", "is", null),
  ]);
  return new Set([...(data ?? []).flatMap((k) => k.workout_ids), ...(auto ?? []).map((s) => s.workout_id)]);
}

type LibTemplate = {
  nombre: string;
  objetivo: string;
  duracion_min: number;
  intensidad?: number;
  notas: string;
  tags: string[];
  items: { name: string; group_label: string; sets: number; reps: string; notes: string | null }[];
};

/** Busca la sesión modelo en la biblioteca del entrenador y, si no está, la crea. */
export async function ensureLibrarySession(
  supabase: SupabaseClient<Database>,
  orgId: string,
  tpl: LibTemplate,
): Promise<{ error?: string; id?: string; name?: string; created?: boolean }> {
  const { data: existing } = await supabase
    .from("workouts")
    .select("id, name")
    .eq("org_id", orgId)
    .is("program_id", null)
    .is("athlete_id", null)
    .eq("name", tpl.nombre)
    .limit(1)
    .maybeSingle();
  if (existing) return existing;
  const names = [...new Set(tpl.items.map((i) => i.name))];
  const { data: lib } = await supabase
    .from("exercises")
    .select("id, name, org_id")
    .or(`org_id.is.null,org_id.eq.${orgId}`)
    .eq("archived", false)
    .in("name", names);
  const ids = new Map<string, string>();
  for (const e of lib ?? []) if (!ids.has(e.name.toLowerCase()) || e.org_id) ids.set(e.name.toLowerCase(), e.id);
  const missing = names.filter((n) => !ids.has(n.toLowerCase()));
  if (missing.length) return { error: `Faltan en la biblioteca: ${missing.join(", ")}.` };
  const { data: res, error } = await supabase.rpc("import_routine", {
    p_org: orgId,
    p_data: {
      tipo: "sesion",
      nombre: tpl.nombre,
      objetivo: tpl.objetivo,
      duracion_min: tpl.duracion_min,
      ...(tpl.intensidad ? { intensidad: tpl.intensidad } : {}),
      notas: tpl.notas,
      items: tpl.items.map((i) => ({ exercise_id: ids.get(i.name.toLowerCase()), group_label: i.group_label, sets: i.sets, reps: i.reps, notes: i.notes })),
    } as never,
  });
  if (error || !res) return { error: "No pudimos crear la sesión. Probá de nuevo." };
  const id = (res as { id: string }).id;
  await supabase.from("workouts").update({ tags: tpl.tags }).eq("id", id);
  return { id, name: tpl.nombre, created: true };
}
const DOW: Record<string, number> = { lun: 1, mar: 2, mie: 3, jue: 4, vie: 5, sab: 6, dom: 7 };
export const weekdayNumbers = (days: string[] | null | undefined) => (days ?? []).map((d) => DOW[d]).filter(Boolean);

/**
 * Adapta la planificación del alumno a los torneos que vienen (lo llama el entrenador al
 * cargar, cambiar o borrar un torneo, o con el botón del plan):
 * 1. En cada día de un torneo de 3 estrellas o más agrega una sesión «Durante el torneo»
 *    (movilidad, algo de fuerza, técnica aplicada y stretching). Si el torneo se borra o cambia, se saca.
 * 2. Las sesiones que caen en días de torneo (o el día antes de uno importante) pasan al día libre
 *    más cercano de esa semana. Si esa semana no tiene lugar, se quitan (quedan guardadas).
 * 3. Cada semana baja el % y las series según la importancia del torneo (solo baja; ver adaptWeeks).
 * Todo guarda lo original: «Volver a la original» lo deshace.
 */
export async function adaptPlan(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  manual: Record<string, number> = {},
): Promise<{ error?: string; moved: number; removed: number; added: number; summary: string }> {
  const today = todayISO();
  const first = mondayOf(today);
  const last = addDays(first, PLAN_WEEKS * 7 - 1);
  const fail = (error: string, moved = 0, removed = 0, added = 0) => ({ error, moved, removed, added, summary: "" });
  const [{ data: athlete }, { data: comps }, { count: planned }] = await Promise.all([
    supabase.from("athletes").select("org_id, training_days").eq("id", athleteId).maybeSingle(),
    supabase
      .from("calendar_events")
      .select("id, title, start_date, end_date, importance")
      .eq("athlete_id", athleteId)
      .eq("kind", "torneo")
      .gte("end_date", addDays(first, -14))
      .lte("start_date", last),
    supabase
      .from("scheduled_workouts")
      .select("id", { count: "exact", head: true })
      .eq("athlete_id", athleteId)
      .eq("status", "planned")
      .is("auto_event", null)
      .gte("date", today)
      .lte("date", last),
  ]);
  if (!athlete) return fail("No encontramos al alumno.");
  const list = comps ?? [];

  // 1. «Durante el torneo»: solo si tiene sesiones asignadas (una planificación).
  const days = planned ? duringDays(list, today) : [];
  let template: string | null = null;
  if (days.length) {
    const t = await ensureLibrarySession(supabase, athlete.org_id, DURING_TEMPLATE);
    template = t.id ?? null;
  }
  const { data: added, error: syncError } = await supabase.rpc("sync_tournament_sessions", {
    p_athlete: athleteId,
    p_template: template as string,
    p_days: days,
  });
  if (syncError) return fail("No pudimos agregar las sesiones de los días de torneo.");

  // 2. Lo que se quitó por un torneo que ya no está (o cambió de fecha) vuelve a su día.
  const blocked = blockedDays(list);
  const { data: gone } = await supabase.from("plan_removed").select("id, date").eq("athlete_id", athleteId).gte("date", today);
  const back = (gone ?? []).filter((r) => !blocked.has(r.date)).map((r) => r.id);
  let returned = 0;
  if (back.length) {
    const { data: n, error } = await supabase.rpc("return_removed", { p_athlete: athleteId, p_ids: back });
    if (error) return fail("No pudimos devolver las sesiones quitadas.", 0, 0, added ?? 0);
    returned = n ?? 0;
  }

  // 3. Mover (o quitar si no hay lugar) lo que pisa un torneo.
  const [{ data: sched }, kitIds] = await Promise.all([
    supabase.from("scheduled_workouts").select("id, workout_id, date, status, workouts(name)").eq("athlete_id", athleteId).gte("date", today).lte("date", last),
    kitWorkoutIds(supabase, athleteId),
  ]);
  const sessions = (sched ?? []).map((s) => ({ id: s.id, date: s.date, status: s.status, name: s.workouts?.name ?? "Sesión", fixed: kitIds.has(s.workout_id) }));
  const all = proposeMoves(today, sessions, list, weekdayNumbers(athlete.training_days));
  const moves = all.filter((m) => m.to);
  const stuck = all.filter((m) => !m.to);
  if (moves.length) {
    const { error } = await supabase.rpc("move_sessions", { p_athlete: athleteId, p_moves: moves.map((m) => ({ id: m.id, date: m.to })) });
    if (error) return fail("No pudimos mover las sesiones que pisan el torneo.", 0, 0, added ?? 0);
  }
  let removed = 0;
  for (const [event, ids] of groupBy(stuck)) {
    const { data: n, error } = await supabase.rpc("remove_sessions", { p_athlete: athleteId, p_ids: ids, p_event: event });
    if (error) return fail("No pudimos quitar las sesiones que pisan el torneo.", moves.length, removed, added ?? 0);
    removed += n ?? 0;
  }

  // 4. % y series de cada semana.
  const plan = buildPlan(today, list, PLAN_WEEKS);
  const { error } = await supabase.rpc("apply_week_plan", { p_athlete: athleteId, p_weeks: adaptWeeks(plan.weeks, manual) });
  if (error) return fail("No pudimos adaptar la planificación.", moves.length, removed, added ?? 0);

  const changed = plan.weeks.filter((w) => w.phase !== "carga" && w.phase !== "fuerza");
  const parts: string[] = [];
  if (changed.length)
    parts.push(
      `la planificación se adaptó (${changed
        .slice(0, 4)
        .map((w) => PHASES[w.phase].label.toLowerCase())
        .join(", ")}${changed.length > 4 ? "…" : ""})`,
    );
  else if (list.length) parts.push("el torneo es de rodaje: la planificación sigue igual");
  if (added) parts.push(added === 1 ? "se agregó 1 sesión «Durante el torneo»" : `se agregaron ${added} sesiones «Durante el torneo»`);
  if (moves.length) parts.push(moves.length === 1 ? "1 sesión pasó a otro día" : `${moves.length} sesiones pasaron a otro día`);
  if (removed) parts.push(removed === 1 ? "1 sesión se quitó por el torneo (vuelve con «Volver a la original»)" : `${removed} sesiones se quitaron por el torneo (vuelven con «Volver a la original»)`);
  if (returned) parts.push(returned === 1 ? "1 sesión quitada volvió a su día" : `${returned} sesiones quitadas volvieron a su día`);
  return { moved: moves.length, removed, added: added ?? 0, summary: joinEs(parts) };
}

function groupBy(moves: { id: string; comp: { id: string } }[]) {
  const out = new Map<string, string[]>();
  for (const m of moves) out.set(m.comp.id, [...(out.get(m.comp.id) ?? []), m.id]);
  return out;
}

/** «a, b y c» */
function joinEs(parts: string[]) {
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}`;
}
