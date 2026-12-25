import { requireAthlete } from "@/lib/session";
import { ProgressView, ScoreHero, StrengthCard, loadProgress } from "@/components/progress/progress-view";
import { LiftsForm } from "@/components/progress/lifts-form";
import { LiftsFold } from "@/components/progress/lifts-fold";
import { StreakHero } from "@/components/progress/fire";
import { ExpressHistory } from "@/components/express/express-history";
import { Card } from "@/components/ui/card";
import Link from "@/components/link";
import { saveMyLifts } from "../actions";

export const metadata = { title: "Progreso" };

export default async function Page() {
  const { athlete, supabase } = await requireAthlete();
  const p = await loadProgress(supabase, athlete);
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
      <StrengthCard
        p={p}
        liftsSlot={
          <LiftsFold initiallyOpen={!mine.length} summary={mine.length ? "Corregir mis pesos de este mes" : "Cargar mis pesos de este mes"}>
            <LiftsForm action={saveMyLifts} current={current} previous={previous} />
          </LiftsFold>
        }
      />
      <StreakHero f={p.fire} />
      <ScoreHero p={p} />
      <ProgressView p={p} strength />
      <Card id="express" className="scroll-mt-4 p-4">
        <div className="mb-1 flex items-center justify-between gap-3">
          <h2 className="kicker text-accent">Rutinas Express</h2>
          <Link href="/app/express" className="text-sm font-semibold text-accent">
            Ver todas
          </Link>
        </div>
        <ExpressHistory express={p.express} empty="Rutinas cortas y opcionales. Cuando hagas una, queda anotada acá." />
      </Card>
    </div>
  );
}
