import { requireAthlete } from "@/lib/session";
import { ProgressView, ScoreHero, loadProgress } from "@/components/progress/progress-view";
import { LiftsForm } from "@/components/progress/lifts-form";
import { LiftsFold } from "@/components/progress/lifts-fold";
import { StreakHero } from "@/components/progress/fire";
import { ChallengeCard } from "@/components/progress/challenge-card";
import { ensureMonthChallenges, monthChallenges } from "@/lib/progress-data";
import { monthStart } from "@/lib/progress";
import { todayISO } from "@/lib/dates";
import { saveMyLifts } from "../actions";

export const metadata = { title: "Progreso" };

export default async function Page() {
  const { athlete, supabase } = await requireAthlete();
  const today = todayISO();
  const month = monthStart(today);
  await ensureMonthChallenges(athlete.org_id, month);
  const [p, challenges] = await Promise.all([loadProgress(supabase, athlete), monthChallenges(supabase, athlete.org_id, athlete.id, month)]);
  const mine = p.liftRows.filter((l) => l.month === p.thisMonth);
  const before = p.liftRows.filter((l) => l.month < p.thisMonth);
  const current = Object.fromEntries(mine.map((l) => [l.lift, { kg: l.weight_kg, reps: l.reps }]));
  const previous = Object.fromEntries(before.map((l) => [l.lift, { kg: l.weight_kg, reps: l.reps }])); // el último pisa a los anteriores

  return (
    <div className="space-y-4">
      <div className="pt-2">
        <p className="kicker text-muted-fg">Tu evolución</p>
        <h1 className="text-4xl">Progreso</h1>
      </div>
      <StreakHero f={p.fire} />
      <ScoreHero p={p} />
      <ProgressView
        p={p}
        liftsSlot={
          <LiftsFold initiallyOpen={!mine.length} summary={mine.length ? "Corregir mis pesos de este mes" : "Cargar mis pesos de este mes"}>
            <LiftsForm action={saveMyLifts} current={current} previous={previous} />
          </LiftsFold>
        }
      />
      {challenges.length ? (
        <section id="desafios" className="scroll-mt-20 space-y-3">
          <h2 className="section-title">Desafíos del mes</h2>
          <p className="-mt-1 text-sm text-muted-fg">Fuera de la rutina. Cada desafío tiene etapas: marcá cada vez que lo hagas y suma puntos.</p>
          <ul className="space-y-3">
            {challenges.map((c, i) => (
              <ChallengeCard key={c.id} {...c} index={i} doneToday={c.lastDay === today} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
