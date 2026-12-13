"use client";
import { useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react";
import Link from "@/components/link";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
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
      className="mt-3 grid h-[70px] w-[70px] shrink-0 place-items-center rounded-full transition-[background] duration-700"
      style={{ background: `conic-gradient(#16a34a 0 ${pct(done)}%, rgb(22 163 74 / 0.28) ${pct(done)}% ${pct(done + plus)}%, var(--color-muted) ${pct(done + plus)}%)` }}
    >
      <div className="flex h-[54px] w-[54px] flex-col items-center justify-center rounded-full bg-card">
        <b className="font-display text-[21px] leading-none font-black italic">
          {done}/{total}
        </b>
        <span className="mt-0.5 font-condensed text-[8.5px] font-bold tracking-[0.14em] text-muted-fg uppercase">Semana</span>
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
    <div ref={track} className="relative mt-4 h-[60px] touch-none overflow-hidden rounded-full bg-emerald-700 select-none">
      <div aria-hidden className="absolute inset-y-0 left-0 rounded-full bg-emerald-500/60" style={{ width: x + 58 }} />
      <p
        aria-hidden
        className="pointer-events-none absolute inset-0 flex items-center justify-center pl-12 font-condensed text-[14px] font-bold tracking-[0.14em] text-white uppercase"
        style={{ opacity: 1 - progress }}
      >
        {busy ? "Guardando…" : "Deslizá si la hiciste"}
        <span className="gap-chev ml-2 flex text-[20px] leading-none font-black text-[#ffc928]">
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
          "absolute top-[5px] left-[5px] grid h-[50px] w-[50px] cursor-grab place-items-center rounded-full border-2 border-white bg-emerald-500 text-white active:cursor-grabbing",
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
export function WeekGap({ rows, week }: { rows: Row[]; week: GapWeek | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ row: Row; week: GapWeek; status: "done" | "partial" } | null>(null);
  const [extras, setExtras] = useState(false);
  // Pedido de Manu (13/12): plegada; se abre al tocar. Al marcar queda abierta para festejar.
  const [open, setOpen] = useState(false);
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
      else {
        setDone(snap);
        setOpen(true);
      }
    });

  const days = w.days.map((d) => (done && d.ids.includes(target.id) ? { ...d, state: "done" as const } : d));
  const doneCount = done ? w.done + 1 : w.done;

  return (
    <section
      data-testid="sin-marcar"
      aria-live="polite"
      className={cn("notch-lg relative overflow-hidden rounded-[6px] border-t-[5px] bg-card px-4 pt-4 pb-4 shadow-card", done ? "border-t-emerald-600" : "gap-hot border-t-accent")}
    >
      {/* Marca: rayas rojas en la esquina y la pregunta calada de fondo */}
      <span aria-hidden className={cn("gap-stripe pointer-events-none absolute -top-2 -right-10 h-2.5 w-32 rotate-[35deg]", done ? "bg-emerald-600" : "bg-accent")} />
      <span aria-hidden className={cn("gap-stripe pointer-events-none absolute top-3 -right-12 h-1 w-32 rotate-[35deg]", done ? "bg-emerald-600" : "bg-accent")} />
      <span aria-hidden className="watermark right-[-4px] -bottom-3 text-[96px]" style={{ WebkitTextStroke: "1.5px color-mix(in srgb, var(--color-fg) 9%, transparent)" }}>
        {done ? "Sumada" : "¿Y ayer?"}
      </span>
      {done ? (
        <>
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_60%_at_30%_40%,rgb(22_163_74/0.16),transparent_70%)]" />
          <div aria-hidden className="gap-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-emerald-400/30 to-transparent" />
          <span
            aria-hidden
            className="gap-pop absolute top-4 right-[76px] z-10 rounded-[3px] bg-emerald-600 px-1.5 py-0.5 font-display text-[18px] leading-none font-black text-white italic"
          >
            +1
          </span>
        </>
      ) : null}
      {!open && !done ? (
        <button type="button" onClick={() => setOpen(true)} aria-expanded={false} className="relative flex w-full items-center justify-between gap-3 text-left">
          <span className="min-w-0">
            <span className="kicker text-accent">Tu semana tiene un hueco</span>
            <span className="mt-1 block font-display text-[30px] leading-[0.95] font-black uppercase italic">¿La hiciste?</span>
            <span className="mt-1 block truncate font-condensed text-[15px] font-bold tracking-[0.04em] uppercase">
              <span className="text-accent">{target.name}</span> <span className="text-muted-fg">· {target.when}</span>
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-center gap-1">
            <span className="grid h-11 w-11 place-items-center rounded-full border-[3px] border-dashed border-accent font-display text-[20px] font-black text-accent">
              {rows.length > 1 ? rows.length : "?"}
            </span>
            <span className="flex items-center font-condensed text-[11px] font-bold tracking-[0.1em] text-accent uppercase">
              Marcar <ChevronDown size={14} aria-hidden />
            </span>
          </span>
        </button>
      ) : (
        <>
          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={cn("kicker", done ? "text-emerald-600" : "text-accent")}>{done ? "¡Listo! Quedó guardado" : "Tu semana tiene un hueco"}</p>
              <h2 className="mt-1.5 font-display text-[42px] leading-[0.9] font-black uppercase italic">{done ? "¡Sumada!" : "¿La hiciste?"}</h2>
              <p className="mt-1.5 font-condensed text-[16px] font-bold tracking-[0.04em] uppercase">
                <span className="text-accent">{target.name}</span> <span className="text-muted-fg">· {done ? "Tu semana subió" : target.when}</span>
              </p>
            </div>
            <WeekRing done={doneCount} total={w.total} plus={done ? 0 : 1} />
          </div>

          <ol className="relative mt-4 grid grid-cols-7 gap-1 border-t border-border pt-3">
            {days.map((d) => {
              const isTarget = d.ids.includes(target.id);
              return (
                <li
                  key={d.date}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-[4px] py-1.5 font-condensed text-[11px] font-bold tracking-[0.08em]",
                    isTarget ? (done ? "bg-emerald-600/10 text-emerald-700 dark:text-emerald-400" : "bg-accent-soft text-accent") : "text-muted-fg",
                  )}
                >
                  {d.label}
                  <span className={cn("font-display text-[15px] leading-none font-black italic", isTarget ? "" : "text-fg/70")}>{Number(d.date.slice(8))}</span>
                  <span
                    className={cn(
                      "mt-0.5 grid h-8 w-8 place-items-center rounded-full text-[17px] font-black",
                      d.state === "done" && "bg-emerald-600 text-white",
                      d.state === "done" && isTarget && "gap-pop shadow-[0_0_0_5px_rgb(22_163_74/0.25)]",
                      (d.state === "missing" || d.state === "skipped") && !isTarget && "bg-muted text-muted-fg",
                      d.state === "planned" && "border-2 border-border",
                      d.state === "missing" && isTarget && "border-[3px] border-dashed border-accent bg-card text-accent",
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
              <p className="notch relative mt-4 flex h-[60px] items-center justify-center gap-2 rounded-[4px] bg-emerald-600 font-condensed text-[14px] font-bold tracking-[0.1em] text-white uppercase">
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
                <Link
                  href={`/app/sesion/${others[0].id}#cerrar`}
                  className="relative mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 text-[13px] text-muted-fg"
                >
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
          {!done ? (
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-expanded={true}
              className="relative mx-auto mt-2 flex items-center gap-1 font-condensed text-[11px] font-bold tracking-[0.1em] text-muted-fg uppercase"
            >
              Plegar <ChevronDown size={14} className="rotate-180" aria-hidden />
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
