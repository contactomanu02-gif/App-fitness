import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { CHALLENGES_END, type ChallengeStep } from "@/lib/shared/challenges";

type DB = SupabaseClient<Database>;

export type MonthChallenge = { id: string; title: string; points: number; steps: ChallengeStep[]; done: number };

/** Desafíos de un mes anterior a las Rutinas Express, con lo que hizo un alumno (para el informe de ese mes). */
export async function monthChallenges(supabase: DB, orgId: string, athleteId: string, month: string): Promise<MonthChallenge[]> {
  if (month >= CHALLENGES_END) return [];
  const { data: list } = await supabase
    .from("challenges")
    .select("id, title, points, steps")
    .eq("org_id", orgId)
    .eq("month", month)
    .order("sort_order")
    .order("created_at");
  if (!list?.length) return [];
  const { data: logs } = await supabase
    .from("challenge_logs")
    .select("challenge_id")
    .eq("athlete_id", athleteId)
    .in("challenge_id", list.map((c) => c.id));
  return list.map((c) => ({ ...c, steps: c.steps as ChallengeStep[], done: (logs ?? []).filter((l) => l.challenge_id === c.id).length }));
}
