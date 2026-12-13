"use client";
import { useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react";
import Link from "@/components/link";
import { Check, ChevronRight } from "lucide-react";
import { FormError } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { quickFinish } from "@/app/app/actions";
import { SessionExtras } from "./session-extras";

export type GapDay = { label: string; date: string; state: "none" | "done" | "skipped" | "missing" | "planned"; ids: string[] };
export type GapWeek = { days: GapDay[]; done: number; total: number };
type Row = { id: string; date: string; name: string; minutes: number | null; when: string };

/** Anillo de la semana: lo hecho en verde y, en verde claro, lo que suma si marca esta. */
function WeekRing({ done, total, plus }: { done: number; total: number; plus: number }) {
  const pct = (n: number) => (total ? Math.min(100, (n / total) * 100) : 0);
  return (
    <div
      aria-label={`${done} de ${total} entrenamientos de la semana`}
      className="grid h-[70px] w-[70px] shrink-0 place-items-center rounded-full transition-[background] duration-700"
      style={{ background: `conic-gradient(#16a34a 0 ${pct(done)}%, rgb(22 163 74 / 0.28) ${pct(done)}% ${pct(done + plus)}%, var(--color-muted) ${pct(done + plus)}%)` }}
    >
      <div className="grid h-[54px] w-[54px] place-items-center rounded-full bg-card">
        <b className="font-display text-[20px] leading-none font-black italic">
          {done}/{total}
        </b>
      </div>
    </div>
  );
}

/** Deslizador: hay que llevar la bola verde hasta el final (no se marca sin querer). Con teclado, Enter. */
function Slider({ label, onDone, busy }: { label: string; onDone: () => void; busy: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [x, setX] = useState(0);
  const max = () => (track.current ? track.current.clientWidth - 58 : 1);
  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (busy) return;
    start.current = e.clientX - x;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (start.current === null) return;
    setX(Math.max(0, Math.min(max(), e.clientX - start.current)));
  };
  const up = () => {
    if (start.current === null) return;
    start.current = null;
    if (x >= max() * 0.85) {
      setX(max());
      onDone();
    } else setX(0);
  };
  const progress = Math.min(1, x / max());
  return (
    <div ref={track} className="relative mt-4 h-[60px] touch-none rounded-full bg-muted select-none">
      <div aria-hidden className="absolute inset-y-0 left-0 rounded-full bg-emerald-600/25" style={{ width: x + 58 }} />
      <p
        aria-hidden
        className="pointer-events-none absolute inset-0 flex items-center justify-center pl-12 font-condensed text-[14px] font-bold tracking-[0.12em] text-muted-fg uppercase"
        style={{ opacity: 1 - progress }}
      >
        {busy ? "Guardando…" : "Deslizá si la hiciste"} <span className="ml-2 tracking-[-0.1em] text-accent">›››</span>
      </p>
      <button
        type="button"
        aria-label={label}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (!busy) onDone();
          }
        }}
        disabled={busy}
        className={cn(
          "absolute top-[5px] left-[5px] grid h-[50px] w-[50px] cursor-grab place-items-center rounded-full bg-emerald-600 text-white shadow-[0_0_0_6px_rgb(22_163_74/0.22)] active:cursor-grabbing",
          start.current === null && "transition-transform duration-300",
        )}
        style={{ transform: `translateX(${x}px)` }}
      >
        <Check size={24} strokeWidth={3} aria-hidden />
      </button>
    </div>
  );
}

/**
 * «Tu semana tiene un hueco»: la sesión más reciente que quedó sin marcar (últimos 7 días), con su
 * semana y un deslizador para marcarla. Al marcar festeja en el lugar («¡Sumada!»); si queda otra,
 * ofrece seguir con esa. En semanas de torneo no llega nada (se filtra en el servidor).
 */
export function WeekGap({ rows, week }: { rows: Row[]; week: GapWeek | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ row: Row; week: GapWeek; status: "done" | "partial" } | null>(null);
  const [extras, setExtras] = useState(false);
  const target = done?.row ?? rows[0];
  const w = done?.week ?? week;
  if (!target || !w) return null;
  const others = rows.filter((r) => r.id !== target.id);

  const mark = (status: "done" | "partial") =>
    start(async () => {
      setError(null);
      const snap = { row: target, week: w, status };
      const r = await quickFinish(target.id, status);
      if (r?.error) setError(r.error);
      else setDone(snap);
    });

  const days = w.days.map((d) => (done && d.ids.includes(target.id) ? { ...d, state: "done" as const } : d));
  const doneCount = done ? w.done + 1 : w.done;

  return (
    <section
      data-testid="sin-marcar"
      aria-live="polite"
      className={cn(
        "notch-lg relative overflow-hidden rounded-[6px] border-t-[5px] bg-card px-4 pt-4 pb-4 shadow-card",
        done ? "border-t-emerald-600" : "border-t-accent",
      )}
    >
      {done ? <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_60%_at_30%_40%,rgb(22_163_74/0.14),transparent_70%)]" /> : null}
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("kicker", done ? "text-emerald-600" : "text-accent")}>{done ? "¡Listo! Quedó guardado" : "Tu semana tiene un hueco"}</p>
          <h2 className="mt-1.5 font-display text-[40px] leading-[0.92] font-black uppercase italic">{done ? "¡Sumada!" : "¿La hiciste?"}</h2>
          <p className="mt-1.5 font-condensed text-[16px] font-bold tracking-[0.04em] uppercase">
            <span className="text-accent">{target.name}</span> <span className="text-muted-fg">· {done ? "Tu semana subió" : target.when}</span>
          </p>
        </div>
        <WeekRing done={doneCount} total={w.total} plus={done ? 0 : 1} />
      </div>

      <ol className="relative mt-4 flex justify-between border-t border-border pt-3.5">
        {days.map((d) => {
          const isTarget = d.ids.includes(target.id);
          return (
            <li key={d.date} className={cn("flex flex-col items-center gap-1.5 font-condensed text-[11px] font-bold tracking-[0.08em]", isTarget ? (done ? "text-emerald-600" : "text-accent") : "text-muted-fg")}>
              {d.label}
              <span
                className={cn(
                  "grid h-8 w-8 place-items-center rounded-full text-[17px] font-black",
                  d.state === "done" && "bg-emerald-600 text-white",
                  d.state === "done" && isTarget && "shadow-[0_0_0_6px_rgb(22_163_74/0.22)]",
                  (d.state === "missing" || d.state === "skipped") && !isTarget && "bg-muted text-muted-fg",
                  d.state === "planned" && "border-2 border-border",
                  d.state === "missing" && isTarget && "border-[3px] border-dashed border-accent text-accent shadow-[0_0_0_6px_rgb(216_18_27/0.12)]",
                )}
              >
                {d.state === "done" ? (
                  <Check size={15} strokeWidth={3} aria-label="Hecho" />
                ) : d.state === "missing" && isTarget ? (
                  <span aria-label="Sin marcar">?</span>
                ) : d.state === "none" ? (
                  <span className="text-[12px] text-muted-fg/60">·</span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>

      <FormError message={error} />
      {done ? (
        <>
          <p className="relative mt-4 flex h-[60px] items-center justify-center gap-2 rounded-full bg-emerald-600 font-condensed text-[14px] font-bold tracking-[0.1em] text-white uppercase">
            <Check size={22} strokeWidth={3} aria-hidden /> {done.status === "done" ? "Hecha" : "Una parte"} · Tu entrenador ya lo ve
          </p>
          {extras ? (
            <div className="relative mt-3">
              <SessionExtras scheduledId={target.id} rpe={null} minutes={target.minutes} comment={null} pain={false} />
            </div>
          ) : (
            <button type="button" onClick={() => setExtras(true)} className="relative mt-3 block w-full text-center text-[13px] font-semibold text-muted-fg">
              Si querés: <span className="text-fg underline">¿qué tan duro fue?</span>
            </button>
          )}
          {others.length ? (
            <button
              type="button"
              onClick={() => {
                setDone(null);
                setExtras(false);
              }}
              className="relative mt-3 flex w-full items-center justify-between border-t border-border pt-3 text-left text-[13px] text-muted-fg"
            >
              <span>
                Te queda otra: <b className="text-fg first-letter:uppercase">{others[0].when}</b> · {others[0].name}
              </span>
              <span className="flex shrink-0 items-center font-condensed font-bold tracking-wide text-accent uppercase">
                Marcar <ChevronRight size={15} aria-hidden />
              </span>
            </button>
          ) : null}
        </>
      ) : (
        <>
          <Slider label={`Deslizá si hiciste ${target.name} completo`} onDone={() => mark("done")} busy={pending} />
          <div className="relative mt-3 flex justify-center gap-6 text-[13px] font-semibold">
            <button type="button" onClick={() => mark("partial")} disabled={pending} className="underline">
              Hice una parte
            </button>
            <Link href={`/app/sesion/${target.id}?estado=skipped#cerrar`} className="underline">
              No pude
            </Link>
          </div>
          {others.length ? (
            <Link href={`/app/sesion/${others[0].id}#cerrar`} className="relative mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 text-[13px] text-muted-fg">
              <span className="min-w-0">
                <span className="capitalize">{others[0].when}</span> también quedó sin marcar
                {others.length > 1 ? ` (y ${others.length - 1} más)` : ""}
              </span>
              <span className="flex shrink-0 items-center font-condensed font-bold tracking-wide text-accent uppercase">
                Marcar <ChevronRight size={15} aria-hidden />
              </span>
            </Link>
          ) : null}
        </>
      )}
    </section>
  );
}
