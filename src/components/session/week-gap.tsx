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

/** La semana en número grande (como la franja «Tu semana»): lo hecho y el total. */
function WeekCount({ done, total }: { done: number; total: number }) {
  return (
    <div aria-label={`${done} de ${total} entrenamientos de la semana`} className="shrink-0 text-right">
      <b className="font-display text-[46px] leading-none font-black italic">
        {done}
        <span className="opacity-55">/{total}</span>
      </b>
      <span className="block font-condensed text-[10px] font-bold tracking-[0.16em] uppercase opacity-80">Semana</span>
    </div>
  );
}

/** Deslizador: hay que llevar la bola verde hasta el final (no se marca sin querer). Con teclado, Enter. */
function Slider({ label, onDone, busy, ink }: { label: string; onDone: () => void; busy: boolean; ink: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [x, setX] = useState(0);
  const max = () => (track.current ? track.current.clientWidth - 76 : 1);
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
    <div ref={track} className={cn("relative mt-4 h-[60px] touch-none overflow-hidden select-none", ink ? "bg-white/15" : "bg-[#0b0b0b]", " [clip-path:polygon(12px_0,100%_0,calc(100%-12px)_100%,0_100%)]")}>
      <div aria-hidden className="absolute inset-y-0 left-0 bg-emerald-600/45" style={{ width: x + 70 }} />
      <p
        aria-hidden
        className="pointer-events-none absolute inset-0 flex items-center justify-center pl-12 font-condensed text-[14px] font-bold tracking-[0.14em] text-white/85 uppercase"
        style={{ opacity: 1 - progress }}
      >
        {busy ? "Guardando…" : "Deslizá si la hiciste"}
        <span className="gap-chev ml-2 flex text-[20px] leading-none font-black text-[#ff3b3f]">
          <span>›</span>
          <span>›</span>
          <span>›</span>
        </span>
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
          "absolute top-[5px] left-[14px] grid h-[50px] w-[50px] cursor-grab place-items-center rounded-full bg-emerald-500 text-white active:cursor-grabbing",
          start.current === null && "gap-pulse transition-transform duration-300",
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
export function WeekGap({ rows, week, ink = false }: { rows: Row[]; week: GapWeek | null; ink?: boolean }) {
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

  // Franja a lo ancho (camino A): roja porque es una acción; negra si debajo viene la roja de «Hoy».
  const hi = ink ? "text-[#ff3b3f]" : "text-[#0b0b0b]";
  return (
    <section
      data-testid="sin-marcar"
      aria-live="polite"
      className={cn("band", ink ? "band-ink" : "band-red")}
      style={done ? { background: "#059669" } : undefined}
    >
      <span aria-hidden className="watermark right-[-4px] bottom-0 text-[96px]" style={{ WebkitTextStroke: "1.5px rgb(255 255 255 / 0.16)" }}>
        {done ? "Sumada" : "¿Y ayer?"}
      </span>
      {done ? (
        <>
          <div aria-hidden className="gap-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
          <span aria-hidden className="gap-pop absolute top-9 right-[92px] z-10 bg-white px-1.5 py-0.5 font-display text-[18px] leading-none font-black text-emerald-700 italic">
            +1
          </span>
        </>
      ) : null}
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("kicker", done ? "text-white" : ink ? "text-[#ff3b3f]" : "text-white")}>{done ? "¡Listo! Quedó guardado" : "Tu semana tiene un hueco"}</p>
          <h2 className="mt-1.5 font-display text-[44px] leading-[0.9] font-black uppercase italic">{done ? "¡Sumada!" : "¿La hiciste?"}</h2>
          <p className="mt-1.5 font-condensed text-[16px] font-bold tracking-[0.04em] uppercase">
            <span className={done ? "text-white" : hi}>{target.name}</span> <span className="text-white/75">· {done ? "Tu semana subió" : target.when}</span>
          </p>
        </div>
        <WeekCount done={doneCount} total={w.total} />
      </div>

      <ol className="relative mt-4 grid grid-cols-7 gap-1.5">
        {days.map((d) => {
          const isTarget = d.ids.includes(target.id);
          return (
            <li key={d.date} className="flex flex-col items-center gap-1 font-condensed text-[11px] font-bold tracking-[0.08em]">
              <span
                className={cn(
                  "slant grid h-9 w-full place-items-center text-[17px] font-black",
                  d.state === "done" && (isTarget ? "gap-pop bg-white text-emerald-700" : "bg-emerald-500 text-white"),
                  (d.state === "missing" || d.state === "skipped") && !isTarget && "bg-white/25",
                  d.state === "planned" && "border-2 border-white/45",
                  d.state === "missing" && isTarget && "border-[3px] border-dashed border-white bg-white text-accent",
                  d.state === "none" && "bg-white/10",
                )}
              >
                <span className="inline-block skew-x-[14deg]">
                  {d.state === "done" ? (
                    <Check size={16} strokeWidth={3} aria-label="Hecho" />
                  ) : d.state === "missing" && isTarget ? (
                    <span aria-label="Sin marcar">?</span>
                  ) : null}
                </span>
              </span>
              <span className={isTarget ? "text-white" : "text-white/60"}>
                {d.label} {Number(d.date.slice(8))}
              </span>
            </li>
          );
        })}
      </ol>

      <FormError message={error} />
      {done ? (
        <>
          <p className="relative mt-4 flex h-[60px] items-center justify-center gap-2 bg-white font-condensed text-[14px] font-bold tracking-[0.1em] text-emerald-700 uppercase [clip-path:polygon(12px_0,100%_0,calc(100%-12px)_100%,0_100%)]">
            <Check size={22} strokeWidth={3} aria-hidden /> {done.status === "done" ? "Hecha" : "Una parte"} · Tu entrenador ya lo ve
          </p>
          {extras ? (
            <div className="relative mt-3 rounded-[4px] bg-card p-3 text-fg">
              <SessionExtras scheduledId={target.id} rpe={null} minutes={target.minutes} comment={null} pain={false} />
            </div>
          ) : (
            <button type="button" onClick={() => setExtras(true)} className="relative mt-3 block w-full text-center text-[13px] font-semibold text-white/80">
              Si querés: <span className="text-white underline">¿qué tan duro fue?</span>
            </button>
          )}
          {others.length ? (
            <button
              type="button"
              onClick={() => {
                setDone(null);
                setExtras(false);
              }}
              className="relative mt-3 flex w-full items-center justify-between border-t border-white/30 pt-3 text-left text-[13px] text-white/80"
            >
              <span>
                Te queda otra: <b className="text-white first-letter:uppercase">{others[0].when}</b> · {others[0].name}
              </span>
              <span className="flex shrink-0 items-center font-condensed font-bold tracking-wide text-white uppercase">
                Marcar <ChevronRight size={15} aria-hidden />
              </span>
            </button>
          ) : null}
        </>
      ) : (
        <>
          <Slider label={`Deslizá si hiciste ${target.name} completo`} onDone={() => mark("done")} busy={pending} ink={ink} />
          <div className="relative mt-3 flex justify-center gap-6 text-[13px] font-semibold">
            <button type="button" onClick={() => mark("partial")} disabled={pending} className="underline">
              Hice una parte
            </button>
            <Link href={`/app/sesion/${target.id}?estado=skipped#cerrar`} className="underline">
              No pude
            </Link>
          </div>
          {others.length ? (
            <Link href={`/app/sesion/${others[0].id}#cerrar`} className="relative mt-3 flex items-center justify-between gap-2 border-t border-white/30 pt-3 text-[13px] text-white/80">
              <span className="min-w-0">
                <span className="capitalize">{others[0].when}</span> también quedó sin marcar
                {others.length > 1 ? ` (y ${others.length - 1} más)` : ""}
              </span>
              <span className={cn("flex shrink-0 items-center font-condensed font-bold tracking-wide uppercase", ink ? "text-[#ff3b3f]" : "text-white")}>
                Marcar <ChevronRight size={15} aria-hidden />
              </span>
            </Link>
          ) : null}
        </>
      )}
    </section>
  );
}
