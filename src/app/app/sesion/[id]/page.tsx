import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDown, ChevronLeft, CircleCheckBig } from "lucide-react";
import { FinishForm } from "./cerrar/finish-form";
import { requireAthlete } from "@/lib/session";
import { Badge, Card } from "@/components/ui/card";
import { labelOf } from "@/lib/athletes";
import { SCHEDULE_STATUS } from "@/lib/calendar";
import { tipMaker, withWeight } from "@/lib/session-tips";
import { testMaxes } from "@/lib/max-test";
import { RM_REFRESH_DAYS, combinedMaxes, isFeel, isKeyLift, quickKgs, mergeMaxes, ownMaxes, perHandName, refOf, repsNumber } from "@/lib/intensity";
import { IntensityCard } from "@/components/session/intensity-guide";
import { SessionBadges, SessionBlocks } from "@/components/session/session-view";
import { addDays, longDate, todayISO } from "@/lib/dates";
import { fmtKg } from "@/lib/progress";
import { loadAthleteSession } from "@/lib/session-data";
import { FormNotice } from "@/components/ui/form";
import { ReopenButton } from "./reopen-button";
import { ExerciseIssue, SwapNote } from "@/components/session/exercise-issue";

export const metadata = { title: "Sesión" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cerrada?: string }>;
}) {
  const { id } = await params;
  const { cerrada } = await searchParams;
  const { supabase, athlete } = await requireAthlete();
  const [data, { data: lifts }, { data: logged }, { data: tests }] = await Promise.all([
    loadAthleteSession(supabase, id, athlete.id, athlete.org_id),
    supabase.from("lift_records").select("month, lift, weight_kg, reps, updated_at").eq("athlete_id", athlete.id),
    // Kilos que anotó al cerrar otras sesiones (los de esta no cuentan, para no pisar la sugerencia de hoy).
    supabase
      .from("set_logs")
      .select("exercise_id, est_max_kg, load_kg, logged_at, exercises(name)")
      .eq("athlete_id", athlete.id)
      .neq("scheduled_id", id)
      .not("est_max_kg", "is", null)
      .order("logged_at", { ascending: false })
      .limit(400),
    // Test de máximos que le tomó el entrenador.
    supabase.from("max_test_results").select("exercise_id, weight_kg, reps, est_max_kg, max_tests(tested_on), exercises(name)").eq("athlete_id", athlete.id),
  ]);
  if (!data) notFound();
  const { s, w, items, photoOf } = data;
  // Ayuda con el %: kilos sugeridos con el test de máximos, los pesos del mes y lo que anotó al cerrar cada sesión.
  const own = mergeMaxes(testMaxes(tests ?? []), ownMaxes(logged ?? []));
  const maxes = combinedMaxes(lifts ?? [], own);
  const tipFor = tipMaker(w.intensity_pct, maxes, own);
  const weighted = items.filter(withWeight);
  const today = todayISO();
  const open = s.status === "planned";
  // Ejercicios con peso donde puede anotar los kilos al cerrar (se necesitan repeticiones para calcular).
  // Los básicos clave se preguntan siempre (para ver cómo suben semana a semana); el resto, una vez
  // y de nuevo recién al mes (o si ya lo anotó en esta sesión, para corregir).
  const askSince = addDays(today, -RM_REFRESH_DAYS);
  const loads = weighted
    .filter((it) => it.exercises && repsNumber(it.reps))
    .filter((it) => {
      const mine = own[it.exercises!.id];
      return isKeyLift(it.exercises!.name) || !mine || mine.date < askSince || s.set_logs.some((l) => l.workout_item_id === it.id && l.load_kg !== null);
    })
    .map((it) => {
      const tip = tipFor(it);
      const prev = s.set_logs.find((l) => l.workout_item_id === it.id && l.load_kg !== null);
      const name = it.exercises!.name;
      return {
        id: it.id,
        name,
        suggested: tip?.kg ? (tip.kg.from === tip.kg.to ? fmtKg(tip.kg.to) : `${fmtKg(tip.kg.from)} a ${fmtKg(tip.kg.to)}`) : null,
        quick: quickKgs(tip?.kg),
        key: isKeyLift(name),
        perHand: refOf(name)?.perHand ?? perHandName(name),
        kg: prev ? Number(prev.load_kg) : null,
        reps: prev?.reps ?? repsNumber(it.reps)!,
        pct: w.intensity_pct,
        feel: prev && isFeel(prev.feel) ? prev.feel : null,
      };
    })
    // Primero los básicos clave.
    .sort((a, b) => Number(b.key) - Number(a.key));
  const logsFor = (itemId: string) =>
    s.set_logs
      .filter((l) => l.workout_item_id === itemId)
      .sort((a, b) => a.set_number - b.set_number);

  return (
    <div className="space-y-4">
      <Link
        href={`/app/calendario?mes=${s.date.slice(0, 7)}`}
        className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg"
      >
        <ChevronLeft size={16} /> Calendario
      </Link>
      <div>
        <p className="kicker text-muted-fg">
          {s.date === today ? "Hoy" : longDate(s.date)}
        </p>
        <h1 className="mt-1 text-[40px]">{w.name}</h1>
        <SessionBadges pct={w.intensity_pct} minutes={w.est_duration_min} count={items.length} focus={w.focus}>
          {s.status !== "planned" ? <Badge tone="accent">{labelOf(SCHEDULE_STATUS, s.status)}</Badge> : null}
        </SessionBadges>
        {w.goal ? <p className="mt-3 text-sm">{w.goal}</p> : null}
      </div>
      {cerrada ? (
        <FormNotice message="¡Listo! Tu entrenador ya puede ver cómo te fue." />
      ) : null}
      {open ? (
        <a
          href="#cerrar"
          className="notch hero-brand flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm text-white"
        >
          <span>
            Hacé los ejercicios a tu ritmo. <b>Cuando termines, marcalo al final.</b>
          </span>
          <ArrowDown size={18} className="shrink-0 text-accent" />
        </a>
      ) : (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              {labelOf(SCHEDULE_STATUS, s.status)}
            </p>
            <ReopenButton scheduledId={s.id} />
          </div>
          <p className="mt-1 text-sm text-muted-fg">
            {[
              s.duration_min ? `${s.duration_min} min` : null,
              s.session_rpe ? `Esfuerzo ${s.session_rpe}/10` : null,
              s.pain ? `Dolor en ${s.pain_area} (${s.pain_level}/10)` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {s.comment ? (
            <p className="mt-2 text-sm whitespace-pre-line">{s.comment}</p>
          ) : null}
        </Card>
      )}
      {w.notes ? (
        <Card className="p-4 text-sm whitespace-pre-line">{w.notes}</Card>
      ) : null}
      {w.intensity_pct && weighted.length ? (
        <IntensityCard pct={w.intensity_pct} maxes={maxes} hasOwn={Object.keys(own).length > 0} />
      ) : null}

      <SessionBlocks
        items={items}
        photoOf={photoOf}
        tipFor={tipFor}
        below={(it) => {
          const logs = logsFor(it.id);
          return (
            <>
              {it.swap ? <SwapNote swap={it.swap} /> : null}
              {logs.length ? (
                <p className="mt-2 text-xs text-muted-fg">
                  Hiciste: {logs.map((l) => `${l.reps ?? "–"}${l.load_kg !== null ? ` × ${Number(l.load_kg)} kg` : ""}`).join(" · ")}
                </p>
              ) : null}
            </>
          );
        }}
        footer={(it) =>
          open && it.exercises ? <ExerciseIssue scheduledId={s.id} itemId={it.id} exerciseId={it.exercises.id} exerciseName={it.exercises.name} /> : null
        }
      />

      {open ? (
        <section id="cerrar" className="scroll-mt-20 overflow-hidden rounded-2xl border-2 border-success/40 bg-success-soft">
          <div className="flex items-center gap-3 bg-emerald-600 px-4 py-3 text-white">
            <CircleCheckBig size={26} />
            <div>
              <h2 className="font-display text-[26px] leading-none font-extrabold uppercase">¿Hiciste el entrenamiento?</h2>
              <p className="text-xs text-white/85">Marcalo acá así tu entrenador sabe si entrenaste.</p>
            </div>
          </div>
          <div className="p-4">
            <FinishForm scheduledId={s.id} duration={w.est_duration_min} initialStatus={null} loads={loads} />
          </div>
        </section>
      ) : null}
    </div>
  );
}
