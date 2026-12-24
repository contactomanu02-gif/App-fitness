import { ArrowDown, CircleCheckBig, Smartphone } from "lucide-react";
import { IntensityCard } from "@/components/session/intensity-guide";
import { SessionBadges, SessionBlocks, SessionNotes } from "@/components/session/session-view";
import { combinedMaxes, mergeMaxes, ownMaxes } from "@/lib/intensity";
import { testMaxes } from "@/lib/max-test";
import { tipMaker, withWeight } from "@/lib/session-tips";
import type { loadWorkoutPreview } from "@/lib/session-data";

type Preview = NonNullable<Awaited<ReturnType<typeof loadWorkoutPreview>>>;

/**
 * «Vista alumno»: la sesión armada igual que en el celular del alumno, solo para leer.
 * Sin botones que guarden nada: el entrenador la edita en «Editar».
 */
export function StudentPreview({ data, kicker, athleteName, express }: { data: Preview; kicker?: string | null; athleteName?: string | null; express?: boolean }) {
  const { w, items, photoOf, lifts, logged, tests } = data;
  const own = mergeMaxes(testMaxes(tests), ownMaxes(logged));
  const maxes = combinedMaxes(lifts, own);
  const tip = tipMaker(w.intensity_pct, maxes, own);
  // Sin el aviso «Cargá tu sentadilla del mes»: es para el alumno, no para el entrenador.
  const tipFor = (it: Parameters<typeof tip>[0]) => {
    const t = tip(it);
    return t ? { ...t, needsLift: null } : null;
  };
  const weighted = items.some(withWeight);
  return (
    <div className="max-w-xl space-y-4" data-testid="vista-alumno">
      <p className="flex items-start gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-xs text-muted-fg">
        <Smartphone size={16} className="mt-px shrink-0 text-accent" />
        <span>
          Así la ve {athleteName ? <b className="text-fg">{athleteName}</b> : "el alumno"} en el celular. Es solo para leer: para cambiar algo, tocá <b className="text-fg">Editar</b>.
          {w.intensity_pct && weighted ? (athleteName ? ` Los kilos sugeridos salen de los pesos de ${athleteName}.` : " Los kilos sugeridos aparecen cuando se la asignás a un alumno (salen de sus pesos).") : ""}
        </span>
      </p>
      <div>
        {kicker ? <p className="kicker text-muted-fg">{kicker}</p> : null}
        <h2 className="mt-1 font-display text-[40px] leading-none font-extrabold">{w.name}</h2>
        <SessionBadges pct={w.intensity_pct} minutes={w.est_duration_min} count={items.length} focus={w.focus} />
        {w.goal ? <p className="mt-3 text-sm">{w.goal}</p> : null}
      </div>
      <div className="notch hero-brand flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm text-white">
        <span>
          Hacé los ejercicios a tu ritmo. <b>Cuando termines, marcalo al final.</b>
        </span>
        <ArrowDown size={18} className="shrink-0 text-accent" />
      </div>
      <SessionNotes notes={w.notes} />
      {w.intensity_pct && weighted ? <IntensityCard pct={w.intensity_pct} maxes={maxes} hasOwn={Object.keys(own).length > 0} preview /> : null}
      {items.length ? (
        <SessionBlocks items={items} photoOf={photoOf} tipFor={tipFor} preview />
      ) : (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-fg">Esta sesión todavía no tiene ejercicios.</p>
      )}
      <div className="flex items-center gap-3 rounded-2xl border-2 border-success/40 bg-success-soft px-4 py-3">
        <CircleCheckBig size={24} className="shrink-0 text-success" />
        <p className="text-sm">
          {express ? (
            <>
              <b>Al final, el alumno toca «La hice».</b> Suma en su historial y no cambia el cumplimiento.
            </>
          ) : (
            <>
              <b>Al final, el alumno marca «¿Hiciste el entrenamiento?»</b> (completo, una parte o no) y el esfuerzo del 1 al 10.
            </>
          )}
        </p>
      </div>
    </div>
  );
}
