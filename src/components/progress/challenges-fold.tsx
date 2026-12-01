"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CalendarClock, Check, ChevronDown, Flame, Trophy } from "lucide-react";
import { challengeProgress, type ChallengeStep } from "@/lib/shared/challenges";
import { cn } from "@/lib/utils";
import { logChallenge, undoChallenge } from "@/app/app/actions";
import { CHALLENGE_TONES, ChallengeIcon } from "./challenge-icon";

type Item = { id: string; title: string; icon: string; points: number; steps: ChallengeStep[]; done: number; doneToday: boolean };

/**
 * Desafíos del mes en el inicio del alumno: una tarjeta cerrada con los trofeos.
 * Al tocar el título se despliegan, un renglón por desafío con su tilde para marcarlo.
 * Las etapas y los puntos completos están en Progreso.
 */
export function ChallengesFold({ items, monthLabel, daysLeft, tagline }: { items: Item[]; monthLabel: string; daysLeft: number; tagline: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const total = items.length;
  const finished = items.map((c) => challengeProgress(c.steps, c.done).finished);
  const won = finished.filter(Boolean).length;
  const pts = items.reduce((a, c, i) => a + (finished[i] ? c.points : 0), 0);

  // Llega con #desafios (desde Progreso o un aviso): se abre solo.
  useEffect(() => {
    if (location.hash === "#desafios" && ref.current) ref.current.open = true;
  }, []);

  return (
    <details ref={ref} id="desafios" className="group scroll-mt-20" data-testid="desafios">
      <summary className="notch-lg hero-brand relative block cursor-pointer list-none overflow-hidden rounded-2xl p-5 text-white group-open:rounded-b-none [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="watermark -right-3 -bottom-4 text-[110px]">{monthLabel.slice(0, 3)}</span>
        <div className="relative flex items-start justify-between gap-3">
          <p className="kicker text-[#ff3b3f]">Desafíos del mes</p>
          <span className="inline-flex shrink-0 -rotate-3 items-center gap-1 rounded-[3px] bg-accent px-2 py-1 font-condensed text-[11px] font-bold tracking-wider uppercase shadow-lg">
            <CalendarClock size={13} aria-hidden /> {daysLeft === 1 ? "Último día" : `Quedan ${daysLeft} días`}
          </span>
        </div>
        <div className="relative mt-2 flex items-center justify-between gap-3">
          <h2 className="font-display text-[34px] leading-[0.92] font-extrabold uppercase">
            Desafíos de <span className="text-[#ff3b3f]">{monthLabel}</span>
          </h2>
          <ChallengeStickers icons={items.slice(0, 4).map((c) => c.icon)} />
        </div>
        <div className="relative mt-3 flex items-center gap-1.5">
          <div className="flex flex-wrap gap-1.5" aria-label={`${won} de ${total} desafíos cumplidos`}>
            {items.map((c, i) => (
              <span key={c.id} className={cn("grid h-7 w-7 -skew-x-[8deg] place-items-center rounded-[5px]", i < won ? "bg-[#ff3b3f] text-white" : "bg-white/10 text-white/35")}>
                <Trophy size={13} className="skew-x-[8deg]" aria-hidden />
              </span>
            ))}
          </div>
          <span className="ml-1.5 font-display text-xl font-bold tabular-nums">
            {won}/{total}
          </span>
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-white/75 tabular-nums">
            <Flame size={13} className="text-[#ff3b3f]" aria-hidden /> {pts} pts
          </span>
        </div>
        <p className="relative mt-3 text-[13px] text-white/65 group-open:hidden">{tagline}</p>
        <span className="relative mt-4 flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#ff3b3f] font-condensed text-[15px] font-bold tracking-[0.08em] text-white uppercase group-open:bg-white/10">
          <span className="group-open:hidden">Ver los desafíos</span>
          <span className="hidden group-open:inline">Ocultar</span>
          <ChevronDown size={20} strokeWidth={3} className="transition-transform group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      <div className="rounded-b-2xl border border-t-0 border-border bg-card px-4 pb-1 shadow-card">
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

/** Los íconos de los desafíos del mes como stickers inclinados: lo que se viene, de un vistazo. */
function ChallengeStickers({ icons }: { icons: string[] }) {
  if (!icons.length) return null;
  const tilt = ["-rotate-[10deg]", "rotate-[8deg]", "rotate-[6deg]", "-rotate-[7deg]"];
  const tone = ["bg-[#ff3b3f] text-white", "bg-white text-[#0b0b0b]", "bg-white text-[#0b0b0b]", "bg-[#ff3b3f] text-white"];
  return (
    <div className={cn("grid shrink-0 gap-1", icons.length > 1 ? "grid-cols-2" : "grid-cols-1")} aria-hidden>
      {icons.map((icon, i) => (
        <span
          key={i}
          className={cn("sticker grid h-[30px] w-[30px] place-items-center rounded-[7px] shadow-[0_4px_10px_-3px_rgb(0_0_0/0.6)]", tilt[i % 4], tone[i % 4])}
          style={{ animationDelay: `${i * 0.35}s` }}
        >
          <ChallengeIcon icon={icon} size={17} />
        </span>
      ))}
    </div>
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
