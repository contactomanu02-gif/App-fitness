"use client";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { LoadWeek } from "@/lib/weekly-load";

/**
 * Carga semanal: barra gris = planificada, barra roja = lo que hizo (semanas pasadas y la actual).
 * Las semanas que vienen se ven con borde (todavía es plan). Las semanas con torneo llevan una bandera
 * arriba y la columna marcada, para ver la descarga antes de cada competencia.
 */
const W = 480;
const H = 200;
const PAD = { top: 26, right: 6, bottom: 24, left: 30 };
const innerW = W - PAD.left - PAD.right;
const innerH = H - PAD.top - PAD.bottom;

const dm = (s: string) => {
  const [, m, d] = s.split("-").map(Number);
  return `${d}/${m}`;
};
const stars = (n: number | null) => "★".repeat(n ?? 3);

/** Tope redondo del eje (su mitad también queda redonda). */
function niceMax(v: number) {
  const t = v * 1.05;
  const step = t <= 20 ? 10 : t <= 100 ? 20 : t <= 300 ? 50 : 100;
  return Math.ceil(t / step) * step;
}

const detail = (w: LoadWeek) =>
  w.sessions ? `${w.sessions} ${w.sessions === 1 ? "sesión" : "sesiones"} · ${w.sets} series · ${w.pct ?? "—"} %` : "Sin sesiones";

export function WeeklyLoadChart({ weeks }: { weeks: LoadWeek[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(1, ...weeks.map((w) => Math.max(w.planned, w.done ?? 0))));
  const slot = innerW / weeks.length;
  const bw = Math.min(30, slot * 0.68);
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;
  const base = PAD.top + innerH;
  const every = weeks.length > 12 ? 2 : 1;
  const ticks = [0, max / 2, max];
  const bar = (cx: number, w: number, v: number) => {
    const top = y(v);
    const h = Math.max(0, base - top);
    const r = Math.min(3, h);
    return `M${cx - w / 2},${base} V${top + r} Q${cx - w / 2},${top} ${cx - w / 2 + r},${top} H${cx + w / 2 - r} Q${cx + w / 2},${top} ${cx + w / 2},${top + r} V${base} Z`;
  };
  const h = hover === null ? null : weeks[hover];

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-fg">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-muted-fg/35" aria-hidden /> Planificada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-accent" aria-hidden /> Hecha
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm border border-dashed border-muted-fg" aria-hidden /> Lo que viene
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-accent-soft ring-1 ring-accent/40" aria-hidden /> Semana de torneo
        </span>
      </div>
      <div className="relative max-w-[620px]">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Carga semanal: planificada y hecha, con los torneos">
          {weeks.map((w, i) =>
            w.comps.length ? <rect key={`c${i}`} x={PAD.left + slot * i + 1} y={PAD.top - 20} width={slot - 2} height={innerH + 20} rx={4} className="fill-accent-soft" /> : null,
          )}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="fill-muted-fg text-[11px] tabular-nums">
                {Math.round(t)}
              </text>
            </g>
          ))}
          {weeks.map((w, i) => {
            const cx = PAD.left + slot * (i + 0.5);
            const future = !w.past;
            const dim = hover !== null && hover !== i;
            return (
              <g key={w.start} className={cn("transition-opacity", dim && "opacity-55")}>
                {w.planned > 0 ? (
                  <path
                    d={bar(cx, bw, w.planned)}
                    className={future ? "fill-muted-fg/10 stroke-muted-fg" : "fill-muted-fg/30"}
                    strokeWidth={future ? 1.2 : 0}
                    strokeDasharray={future ? "3 2" : undefined}
                  />
                ) : null}
                {w.done ? <path d={bar(cx, bw * 0.56, w.done)} className="fill-accent" /> : null}
                {w.comps.length ? (
                  <g aria-hidden>
                    <path d={`M${cx - 4},${PAD.top - 6} V${PAD.top - 18} L${cx + 5},${PAD.top - 15} L${cx - 4},${PAD.top - 12}`} className="fill-accent stroke-accent" strokeWidth={1.4} strokeLinejoin="round" />
                  </g>
                ) : null}
                {w.spike && !w.comps.length ? (
                  <text x={cx} y={Math.max(PAD.top - 6, y(Math.max(w.planned, w.done ?? 0)) - 4)} textAnchor="middle" className="fill-warn text-[12px] font-bold" aria-hidden>
                    ▲
                  </text>
                ) : null}
                {i % every === 0 || w.current ? (
                  <text x={cx} y={H - 8} textAnchor="middle" className={cn("text-[11px] tabular-nums", w.current ? "fill-fg font-bold" : "fill-muted-fg")}>
                    {w.current ? "Hoy" : dm(w.start)}
                  </text>
                ) : null}
                <rect
                  x={PAD.left + slot * i}
                  y={PAD.top - 20}
                  width={slot}
                  height={innerH + 20}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`Semana del ${dm(w.start)}: planificada ${w.planned}${w.done !== null ? `, hecha ${w.done}` : ""}${w.comps.length ? `, torneo ${w.comps.map((c) => c.title).join(" y ")}` : ""}`}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  onClick={() => setHover(i)}
                  className="outline-none"
                />
              </g>
            );
          })}
        </svg>
        {h && hover !== null ? (
          <div
            className="pointer-events-none absolute z-10 w-max max-w-[220px] -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs shadow-md"
            style={{
              left: `${Math.min(82, Math.max(18, ((PAD.left + slot * (hover + 0.5)) / W) * 100))}%`,
              top: `${(y(Math.max(h.planned, h.done ?? 0)) / H) * 100}%`,
              marginTop: -10,
            }}
            role="status"
          >
            <p className="font-semibold">Semana del {dm(h.start)}{h.current ? " (esta)" : ""}</p>
            <p className="tabular-nums">
              Planificada {h.planned}
              {h.done !== null ? ` · hecha ${h.done}` : ""}
            </p>
            <p className="text-muted-fg">{detail(h)}</p>
            {h.felt !== null ? <p className="text-muted-fg tabular-nums">Esfuerzo × minutos: {h.felt}</p> : null}
            {h.comps.map((c) => (
              <p key={c.id} className="text-accent">
                {c.title} {stars(c.importance)}
              </p>
            ))}
            {h.spike ? <p className="text-warn">Subida fuerte de carga</p> : null}
          </div>
        ) : null}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-xs text-muted-fg">Ver como tabla</summary>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-left text-xs">
            <thead>
              <tr className="text-muted-fg">
                <th className="py-1 pr-2 font-medium">Semana</th>
                <th className="py-1 pr-2 font-medium">Planificada</th>
                <th className="py-1 pr-2 font-medium">Hecha</th>
                <th className="py-1 pr-2 font-medium">Series · %</th>
                <th className="py-1 font-medium">Torneo</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.start} className={cn("border-t border-border", w.current && "font-semibold")}>
                  <td className="py-1 pr-2 tabular-nums">{dm(w.start)}</td>
                  <td className="py-1 pr-2 tabular-nums">{w.planned || "—"}</td>
                  <td className="py-1 pr-2 tabular-nums">{w.done ?? "—"}</td>
                  <td className="py-1 pr-2 tabular-nums">{w.sets ? `${w.sets} · ${w.pct} %` : "—"}</td>
                  <td className="py-1">{w.comps.map((c) => `${c.title} ${stars(c.importance)}`).join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
