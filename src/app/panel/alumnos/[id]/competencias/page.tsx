import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireStaff } from "@/lib/session";
import { addDays, mondayOf, todayISO } from "@/lib/dates";
import { fullName } from "@/lib/utils";
import { buildPlan } from "@/lib/peaking";
import { weekdayNumbers } from "@/lib/adapt-plan";
import { PlanEditor } from "@/components/competition/plan-editor";
import { TournamentMode } from "@/components/competition/tournament-mode";
import { defaultTips } from "@/lib/tournament";
import { loadWeeklyLoad } from "@/lib/weekly-load-data";
import { WeeklyLoadCard } from "@/components/charts/weekly-load-card";

export const metadata = { title: "Plan hacia competencias" };

const WEEKS = 12;


export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, org } = await requireStaff();
  const today = todayISO();
  const first = mondayOf(today);
  const last = addDays(first, WEEKS * 7 - 1);
  const [{ data: athlete }, { data: comps }, { data: sched }, { data: templates }, { data: changes }, { data: kits }, load] = await Promise.all([
    supabase.from("athletes").select("id, first_name, last_name, training_days, sports!athletes_sport_id_fkey(slug)").eq("id", id).eq("org_id", org.id).maybeSingle(),
    supabase
      .from("calendar_events")
      .select("id, title, start_date, end_date, location, importance")
      .eq("athlete_id", id)
      .eq("kind", "torneo")
      .gte("end_date", addDays(first, -14))
      .lte("start_date", last)
      .order("start_date"),
    supabase
      .from("scheduled_workouts")
      .select("id, date, status, workout_id, auto_event, workouts(name, intensity_pct)")
      .eq("athlete_id", id)
      .gte("date", first)
      .lte("date", last)
      .order("date"),
    supabase.from("workouts").select("id, name").eq("org_id", org.id).is("program_id", null).is("athlete_id", null).is("express", null).order("name"),
    supabase.rpc("plan_changes", { p_athlete: id }),
    supabase
      .from("competition_kits")
      .select("event_id, pre_days, pre_workout_id, day_workout_id, post_workout_id, tips, approved_at, workout_ids")
      .eq("athlete_id", id),
    loadWeeklyLoad(supabase, id, today, 4, WEEKS - 1),
  ]);
  if (!athlete) notFound();
  const list = comps ?? [];
  const plan = buildPlan(today, list, WEEKS);
  const kitWorkouts = new Set((kits ?? []).flatMap((k) => k.workout_ids));
  const sessions = (sched ?? [])
    .filter((s) => s.workouts)
    .map((s) => ({ id: s.id, date: s.date, status: s.status, name: s.workouts!.name, pct: s.workouts!.intensity_pct, kit: kitWorkouts.has(s.workout_id) || !!s.auto_event }));

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/panel/alumnos/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
        <ChevronLeft size={16} /> {fullName(athlete)}
      </Link>
      <div className="mt-3">
        <p className="kicker text-muted-fg">Calendario competitivo</p>
      </div>
      <h1 className="mt-1 text-4xl">Plan hacia competencias</h1>
      <p className="mt-1 mb-5 text-sm text-muted-fg">
        Las próximas {WEEKS} semanas de {athlete.first_name}, armadas según la importancia de cada torneo. Cuando cargás un torneo, su planificación se adapta sola y baja la carga según la importancia. Acá ves cómo quedó y podés ajustarla o volver a la original.
      </p>
      <PlanEditor
        athleteId={id}
        today={today}
        comps={list.filter((c) => c.end_date >= today)}
        weeks={plan.weeks}
        days={plan.days}
        sessions={sessions}
        allComps={list}
        trainingDays={weekdayNumbers(athlete.training_days)}
        changes={changes ?? 0}
      />
      <WeeklyLoadCard className="mt-4" weeks={load.weeks} warnings={load.warnings} />
      <div className="mt-4">
        <TournamentMode
          athleteId={id}
          athleteName={athlete.first_name}
          today={today}
          comps={list.filter((c) => addDays(c.end_date, 1) >= today)}
          kits={kits ?? []}
          templates={templates ?? []}
          tips={defaultTips(athlete.sports?.slug)}
        />
      </div>
    </div>
  );
}
