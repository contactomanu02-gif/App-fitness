"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "@/components/link";
import { CalendarClock, Check, ChevronDown, Trophy } from "lucide-react";
import { challengeProgress, type ChallengeStep } from "@/lib/shared/challenges";
import { cn } from "@/lib/utils";
import { logChallenge, undoChallenge } from "@/app/app/actions";
import { CHALLENGE_TONES, ChallengeIcon } from "./challenge-icon";

type Item = { id: string; title: string; icon: string; points: number; steps: ChallengeStep[]; done: number; doneToday: boolean };

/**
 * Desafíos del mes en el inicio del alumno: una tarjeta cerrada con un anillo por desafío.
 * Al tocar el título se despliegan, un renglón por desafío con su tilde para marcarlo.
 * Las etapas y los puntos completos están en Progreso.
 */
export function ChallengesFold({ items, monthLabel, daysLeft }: { items: Item[]; monthLabel: string; daysLeft: number }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const total = items.length;
  const progress = items.map((c) => challengeProgress(c.steps, c.done));
  const won = progress.filter((p) => p.finished).length;

  // Llega con #desafios (desde Progreso o un aviso): se abre solo.
  useEffect(() => {
    if (location.hash === "#desafios" && ref.current) ref.current.open = true;
  }, []);

  return (
    <details ref={ref} id="desafios" className="group scroll-mt-20" data-testid="desafios">
      <summary className="relative block cursor-pointer list-none pt-1 [&::-webkit-details-marker]:hidden">
        <div className="relative flex items-center justify-between gap-3">
          <p className="kicker text-accent">
            Desafíos del mes<span className="sr-only"> de {monthLabel}</span>
          </p>
          <span className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-fg tabular-nums" title={daysLeft === 1 ? "Último día" : `Quedan ${daysLeft} días`}>
              <CalendarClock size={13} aria-hidden /> {daysLeft === 1 ? "Último día" : `${daysLeft} d`}
            </span>
            <span className="font-display text-xl leading-none font-extrabold italic tabular-nums" aria-label={`${won} de ${total} desafíos cumplidos`}>
              {won}/{total}
            </span>
          </span>
        </div>
        <div className="relative mt-3 grid grid-cols-4 gap-2.5" aria-hidden>
          {items.map((c, i) => (
            <span
              key={c.id}
              className={cn(
                "grid h-[72px] place-items-center text-white [clip-path:polygon(10px_0,100%_0,calc(100%-10px)_100%,0_100%)]",
                progress[i].finished ? "bg-success" : "bg-[#0b0b0b] dark:bg-[#202020]",
              )}
            >
              <span className="flex flex-col items-center gap-1">
                {progress[i].finished ? <Trophy size={24} /> : <ChallengeIcon icon={c.icon} size={24} />}
                <span className="h-1 w-9 bg-white/20">
                  <span className="block h-full bg-[#ff3b3f]" style={{ width: `${progress[i].finished ? 100 : progress[i].pct}%` }} />
                </span>
              </span>
            </span>
          ))}
        </div>
        <span className="btn-slant relative mt-3 h-11 bg-accent text-[14px] text-white group-open:bg-[#0b0b0b] dark:group-open:bg-white/15">
          <span className="group-open:hidden">Ver los desafíos</span>
          <span className="hidden group-open:inline">Ocultar</span>
          <ChevronDown size={18} strokeWidth={3} className="transition-transform group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      <div className="mt-3 border-y-2 border-[#0b0b0b] bg-card px-4 pb-1 dark:border-white/20">
        <ul>
          {items.map((c, i) => (
            <ChallengeRow key={c.id} {...c} index={i} />
          ))}
        </ul>
        <p className="border-t border-border py-3 text-xs text-muted-fg">
          Fuera de la rutina. Tocá ✓ cada vez que lo hagas.{" "}
          <Link href="/app/progreso#desafios" className="font-semibold text-accent">
            Ver etapas y puntos
          </Link>
        </p>
      </div>
    </details>
  );
}

function ChallengeRow({ id, title, icon, steps, done, doneToday, index }: Item & { index: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const p = challengeProgress(steps, done);
  const tone = CHALLENGE_TONES[index % CHALLENGE_TONES.length];
  const step = steps[p.stepIndex];
  return (
    <li className="border-t border-border py-3 first:border-t-0">
      <div className="flex items-center gap-3">
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", p.finished ? "bg-success text-white" : tone.chip)}>
          {p.finished ? <Trophy size={18} aria-hidden /> : <ChallengeIcon icon={icon} size={18} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-tight">{title}</p>
          {p.finished ? (
            <p className="text-[13px] font-medium text-success">¡Cumplido!</p>
          ) : (
            <p className="flex min-w-0 text-[13px] text-muted-fg">
              <span className="truncate">{step?.text}</span>
              <span className="shrink-0 whitespace-pre tabular-nums"> · {p.inStep} de {p.stepTimes}</span>
            </p>
          )}
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${title}: ${p.pct}%`}>
            <div className={cn("h-full rounded-full transition-all", p.finished ? "bg-success" : tone.bar)} style={{ width: `${Math.max(p.pct, p.done ? 3 : 0)}%` }} />
          </div>
        </div>
        {p.finished ? null : doneToday ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => start(() => undoChallenge(id))}
            aria-label={`Hecho hoy: ${title}. Tocá para deshacer`}
            title="Hecho hoy (tocá para deshacer)"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-success-soft text-success transition active:scale-95 disabled:opacity-60"
          >
            <Check size={20} strokeWidth={3} aria-hidden />
          </button>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await logChallenge(id);
                if (r.error) setError(r.error);
              })
            }
            aria-label={`Lo hice hoy: ${title}`}
            title="Lo hice hoy"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-fg transition active:scale-95 disabled:opacity-60"
          >
            <Check size={20} strokeWidth={3} aria-hidden />
          </button>
        )}
      </div>
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
    </li>
  );
}
