/* eslint-disable @next/next/no-img-element -- el logo va como <img> para que salga igual en el PDF */
import { LEVELS as ATH_LEVELS, labelOf } from "@/lib/athletes";
import { SIDES, TEST_CATEGORIES, formatResult, isLimited, type AssessmentTest, type Side } from "@/lib/assessments";
import { addDays, isoDow, monthLabel, shortDate } from "@/lib/dates";
import { fmtKg, levelOf } from "@/lib/progress";
import { monthEnd, sessionLabel, statusKey, type Report } from "@/lib/report";
import { expressType } from "@/lib/shared/express";
import { ageFrom } from "@/lib/utils";
import { CoachNote } from "./coach-note";

type Result = { test_id: string; side: string; value: number | null; passed: boolean | null };
export type ReportAssessment = {
  current: { id: string; date: string; res: Result[] };
  previous: { id: string; date: string; res: Result[] } | null;
  tests: AssessmentTest[];
};

/** Cuántas veces aparece cada texto, de más a menos. */
function countBy(list: string[]) {
  const m = new Map<string, number>();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

const dayMonth = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
const monthShort = (m: string) =>
  new Intl.DateTimeFormat("es-AR", { month: "short", timeZone: "UTC" }).format(new Date(`${m.slice(0, 7)}-15T12:00:00Z`)).replace(".", "");
const signed = (n: number, unit = "") => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmtKg(Math.abs(n))}${unit}`;

function Kpi({ label, value, unit, sub, dark }: { label: string; value: string; unit?: string; sub?: string; dark?: boolean }) {
  return (
    <div className={dark ? "rp-kpi rp-kpi-dark" : "rp-kpi"}>
      <p className="rp-kpi-label">{label}</p>
      <p className="rp-kpi-value">
        {value}
        {unit ? <span className="rp-kpi-unit">{unit}</span> : null}
      </p>
      {sub ? <p className="rp-kpi-sub">{sub}</p> : null}
    </div>
  );
}

function Spark({ points }: { points: { month: string; e1rm: number }[] }) {
  if (points.length < 2) return <div className="rp-spark-empty">{points.length ? "Primer control" : "Sin controles"}</div>;
  const W = 180;
  const H = 54;
  const vals = points.map((p) => p.e1rm);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const x = (i: number) => 8 + (i / (points.length - 1)) * (W - 16);
  const y = (v: number) => 8 + (1 - (v - lo) / (hi - lo || 1)) * (H - 22);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.e1rm).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rp-spark" role="img" aria-label="Evolución del máximo estimado">
      <path d={`${d} L${x(points.length - 1)},${H - 14} L${x(0)},${H - 14} Z`} fill="rgb(216 18 27 / 0.08)" />
      <path d={d} fill="none" stroke="#d8121b" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <g key={p.month}>
          <circle cx={x(i)} cy={y(p.e1rm)} r={i === points.length - 1 ? 3.5 : 2.2} fill={i === points.length - 1 ? "#d8121b" : "#0b0b0b"} />
          <text x={x(i)} y={H - 3} textAnchor="middle" fontSize={8.5} fill="#77746e">
            {monthShort(p.month)}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Anillo simple en SVG (sale igual en el PDF). */
function RingSvg({ pct, size, stroke, color, track, children }: { pct: number; size: number; stroke: number; color: string; track: string; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, pct));
  return (
    <span className="rp-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(v / 100) * c} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {children ? <span className="rp-ring-in">{children}</span> : null}
    </span>
  );
}

const DAY_LOOK: Record<string, { cls: string; label: string }> = {
  done: { cls: "rp-d-done", label: "Completa" },
  partial: { cls: "rp-d-partial", label: "Una parte" },
  skipped: { cls: "rp-d-skipped", label: "No pudo" },
  missed: { cls: "rp-d-missed", label: "Sin registrar" },
  torneo: { cls: "rp-d-torneo", label: "Torneo (opcional)" },
  pending: { cls: "rp-d-pending", label: "Por venir" },
};
// Si un día tiene más de una sesión, manda la mejor.
const RANK = ["done", "partial", "pending", "torneo", "missed", "skipped"];

/** El mes en cuadritos de color, de lunes a domingo. */
function MonthGrid({ report: r, today, competitions }: { report: Report; today: string; competitions: { start_date: string; end_date: string }[] }) {
  const first = `${r.month}-01`;
  const last = monthEnd(r.month);
  const byDay = new Map<string, string>();
  for (const x of r.sessions) {
    const k = statusKey(x, today);
    const had = byDay.get(x.date);
    if (!had || RANK.indexOf(k) < RANK.indexOf(had)) byDay.set(x.date, k);
  }
  const isComp = (d: string) => competitions.some((c) => d >= c.start_date && d <= c.end_date);
  const cells: (string | null)[] = Array.from({ length: isoDow(first) - 1 }, () => null);
  for (let d = first; d <= last; d = addDays(d, 1)) cells.push(d);
  const used = new Set(byDay.values());
  return (
    <>
      <div className="rp-cal" role="img" aria-label={`Sesiones de ${monthLabel(r.month)} día por día`}>
        {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
          <span key={i} className="rp-cal-h">{d}</span>
        ))}
        {cells.map((d, i) =>
          d ? (
            <span key={d} className={`rp-cal-d ${byDay.has(d) ? DAY_LOOK[byDay.get(d)!].cls : ""} ${isComp(d) ? "rp-d-comp" : ""}`}>
              {Number(d.slice(8, 10))}
            </span>
          ) : (
            <span key={`e${i}`} />
          ),
        )}
      </div>
      <ul className="rp-cal-legend">
        {Object.entries(DAY_LOOK)
          .filter(([k]) => used.has(k))
          .map(([k, v]) => (
            <li key={k}>
              <span className={`rp-cal-dot ${v.cls}`} /> {v.label}
            </li>
          ))}
        {competitions.length ? (
          <li>
            <span className="rp-cal-dot rp-d-comp" /> Competencia
          </li>
        ) : null}
      </ul>
    </>
  );
}

const CH_COLORS = ["#d8121b", "#0284c7", "#059669", "#7c3aed", "#d97706", "#db2777", "#0d9488"];

export function ReportSheet({
  report: r,
  athlete,
  coachName,
  orgName,
  today,
  assessment,
  competitions,
  injuries,
}: {
  report: Report;
  athlete: { name: string; sport: string | null; level: string | null; birthDate: string | null };
  coachName: string | null;
  orgName: string;
  today: string;
  assessment: ReportAssessment | null;
  competitions: { title: string; start_date: string; end_date: string; location: string | null }[];
  injuries: { body_area: string; status: string; limitations: string | null }[];
}) {
  const level = levelOf(r.score.score);
  const age = ageFrom(athlete.birthDate);
  const s = r.stats;
  const doneCount = s.done + s.partial;
  const label = monthLabel(r.month);

  // Evaluación: pruebas con resultado en la última, agrupadas por categoría
  const ev = assessment;
  const resOf = (list: Result[] | undefined, testId: string, side: string) => list?.find((x) => x.test_id === testId && x.side === side) ?? null;
  const evRows = ev
    ? ev.tests.flatMap((t) =>
        (["-", "I", "D"] as Side[])
          .map((side) => ({ t, side, cur: resOf(ev.current.res, t.id, side), prev: resOf(ev.previous?.res, t.id, side) }))
          .filter((x) => x.cur),
      )
    : [];
  const limitedCount = evRows.filter((x) => isLimited(x.t, x.cur!)).length;

  return (
    <article className="rp-sheet" aria-label={`Informe de ${label}`}>
      {/* ---------------- cabecera: puntaje en anillo, mes y alumno */}
      <header className="rp-head">
        <div className="rp-head-score">
          <RingSvg pct={r.score.score} size={104} stroke={11} color="#ff3b3f" track="rgb(255 255 255 / 0.14)">
            <span className="rp-score-num">{r.score.score}</span>
          </RingSvg>
          <p className="rp-score-label">Puntaje del mes</p>
        </div>
        <div className="rp-head-text">
          <p className="rp-head-kicker">Informe mensual · {label}</p>
          <p className="rp-athlete-name">{athlete.name}</p>
          <p className="rp-athlete-meta">
            {[athlete.sport, labelOf(ATH_LEVELS, athlete.level), age !== null ? `${age} años` : null].filter(Boolean).join(" · ")}
          </p>
          <p className="rp-level">{level.label}</p>
          <ul className="rp-parts-inline">
            {r.score.parts.map((p) => (
              <li key={p.key}>
                {p.label} <b>{p.points}/{p.max}</b>
              </li>
            ))}
          </ul>
        </div>
        <div className="rp-head-brand">
          <img src="/brand/logo-256.png" alt="Fitness Approach" width={40} height={40} className="rp-logo" />
          <div>
            <p className="rp-brand-name">Fitness Approach</p>
            <p className="rp-brand-sub">{orgName && orgName !== "Fitness Approach" ? orgName : "Preparación física"}</p>
          </div>
        </div>
        <span aria-hidden className="rp-head-slash" />
      </header>

      {r.inProgress ? <p className="rp-inprogress">Mes en curso: datos hasta el {shortDate(today)}.</p> : null}

      {/* ---------------- números del mes */}
      <section className="rp-kpis">
        <Kpi
          label="Cumplimiento"
          value={s.pct === null ? "—" : String(s.pct)}
          unit={s.pct === null ? undefined : "%"}
          sub={r.pctChange === null ? "Hechas sobre programadas" : `${signed(r.pctChange, " pts")} vs. mes anterior`}
        />
        <Kpi label="Sesiones" value={fmtKg(doneCount)} unit={` de ${s.total}`} sub={r.pending ? `${r.pending} por delante` : s.minutes ? `${Math.round(s.minutes / 6) / 10} h entrenadas` : undefined} />
        <Kpi label="Esfuerzo" value={s.avgRpe === null ? "—" : fmtKg(s.avgRpe)} unit={s.avgRpe === null ? undefined : "/10"} sub="Promedio de las sesiones" />
      </section>

      <div className="rp-grid2">
        {/* ---------------- el mes en cuadritos */}
        <section className="rp-section">
          <h2 className="rp-h2">
            El mes <span className="rp-h2-sub rp-h2-big">{fmtKg(doneCount)}/{s.total}</span>
          </h2>
          <MonthGrid report={r} today={today} competitions={competitions} />
        </section>

        {/* ---------------- desafíos (meses anteriores) o Rutinas Express */}
        {r.challenges.length ? (
        <section className="rp-section">
          <h2 className="rp-h2">
            Desafíos{" "}
            <span className="rp-h2-sub">{r.share.finished} de {r.challenges.length} cumplidos · {r.share.earned}/{r.share.totalPts} pts</span>
          </h2>
            <ul className="rp-ch-rings">
              {r.challenges.map((c, i) => (
                <li key={c.id}>
                  <RingSvg pct={c.progress.pct} size={50} stroke={6} color={c.progress.finished ? "#047857" : CH_COLORS[i % CH_COLORS.length]} track="#ece9e2">
                    <span className="rp-ch-n">{c.progress.finished ? "✓" : `${c.progress.done}/${c.progress.total}`}</span>
                  </RingSvg>
                  <span className="rp-ch-name">{c.title}</span>
                </li>
              ))}
            </ul>
        </section>
        ) : (
        <section className="rp-section">
          <h2 className="rp-h2">
            Rutinas Express <span className="rp-h2-sub rp-h2-big">{r.express.length}</span>
          </h2>
          {r.express.length ? (
            <ul className="rp-express">
              {countBy(r.express.map((e) => expressType(e.express)?.label ?? e.name)).map(([label, n]) => (
                <li key={label}>
                  <span>{label}</span>
                  <b>{n}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rp-small">Rutinas cortas y opcionales para sumar entre sesiones. Este mes no registró ninguna.</p>
          )}
        </section>
        )}
      </div>

      {/* ---------------- fuerza: un renglón por básico */}
      <section className="rp-section">
        <h2 className="rp-h2">Fuerza</h2>
        <ul className="rp-lift-rows">
          {r.lifts.map((l) => (
            <li key={l.lift} className="rp-lift-row">
              <p className="rp-lift-row-name">{l.label}</p>
              <Spark points={l.series} />
              {l.cur ? (
                <div className="rp-right">
                  <p className="rp-lift-value">
                    {fmtKg(l.cur.weight_kg)}
                    <span className="rp-kpi-unit"> kg × {l.cur.reps}</span>
                  </p>
                  <p className="rp-lift-sub">
                    Máx. est. <b>{fmtKg(l.e1rm!)} kg</b>
                    {l.diff !== null ? <span className={l.diff > 0 ? "rp-up" : l.diff < 0 ? "rp-down" : ""}> {signed(l.diff, " kg")}</span> : null}
                  </p>
                  {l.sinceStart !== null && l.firstMonth ? (
                    <p className="rp-lift-foot">
                      {signed(l.sinceStart, " %")} desde {monthShort(l.firstMonth)} {l.firstMonth.slice(0, 4)}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="rp-right">
                  <p className="rp-lift-value rp-muted">—</p>
                  <p className="rp-lift-sub">{l.prev ? `Último: ${fmtKg(l.prev.weight_kg)} kg × ${l.prev.reps} (${monthShort(l.prev.month)})` : "Sin control cargado"}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
        {!r.liftsLoaded ? <p className="rp-small">Este mes no cargó sus pesos: se piden en el inicio de la app una vez por mes.</p> : null}
      </section>

      {/* ---------------- competencias y molestias */}
      <div className="rp-grid2">
        <section className="rp-section">
          <h2 className="rp-h2">Competencias</h2>
          {competitions.length ? (
            <ul className="rp-list">
              {competitions.map((c) => (
                <li key={`${c.title}${c.start_date}`}>
                  <span className="rp-date">{dayMonth(c.start_date)}{c.end_date !== c.start_date ? `–${dayMonth(c.end_date)}` : ""}</span>
                  <span>
                    <b>{c.title}</b>
                    {c.location ? <span className="rp-muted"> · {c.location}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rp-small">No hay competencias cargadas.</p>
          )}
        </section>
        <section className="rp-section">
          <h2 className="rp-h2">Molestias</h2>
          {r.pains.length || injuries.length ? (
            <ul className="rp-list">
              {r.pains.map((p, i) => (
                <li key={`p${i}`}>
                  <span className="rp-date">{dayMonth(p.date)}</span>
                  <span>
                    <b>{p.pain_area}</b>
                    {p.pain_level ? ` · intensidad ${p.pain_level}/10` : ""}
                  </span>
                </li>
              ))}
              {injuries.map((inj, i) => (
                <li key={`i${i}`}>
                  <span className="rp-date">{inj.status === "activa" ? "Activa" : "En recup."}</span>
                  <span>
                    <b>{inj.body_area}</b>
                    {inj.limitations ? <span className="rp-muted"> · {inj.limitations}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rp-small">No reportó molestias este mes.</p>
          )}
        </section>
      </div>

      {/* ---------------- evaluación */}
      {ev && evRows.length ? (
        <section className="rp-section rp-avoid">
          <h2 className="rp-h2">
            Evaluación física <span className="rp-h2-sub">{shortDate(ev.current.date)}{ev.previous ? ` vs. ${shortDate(ev.previous.date)}` : ""}</span>
          </h2>
          <table className="rp-table">
            <thead>
              <tr>
                <th>Prueba</th>
                {ev.previous ? <th className="rp-right">Anterior</th> : null}
                <th className="rp-right">Actual</th>
              </tr>
            </thead>
            {TEST_CATEGORIES.map((cat) => {
              const rows = evRows.filter((x) => x.t.category === cat.v);
              if (!rows.length) return null;
              return (
                <tbody key={cat.v}>
                  <tr className="rp-cat">
                    <td colSpan={ev.previous ? 3 : 2}>{cat.label}</td>
                  </tr>
                  {rows.map(({ t, side, cur, prev }) => (
                    <tr key={`${t.id}${side}`}>
                      <td>
                        {t.name}
                        {SIDES[side] ? <span className="rp-muted"> · {SIDES[side]}</span> : null}
                      </td>
                      {ev.previous ? <td className="rp-right rp-muted">{prev ? formatResult(t, prev) : "—"}</td> : null}
                      <td className={isLimited(t, cur!) ? "rp-right rp-flag" : "rp-right"}>{formatResult(t, cur!)}</td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
          {limitedCount ? <p className="rp-small"><span className="rp-flag">En rojo</span>: {limitedCount} {limitedCount === 1 ? "prueba" : "pruebas"} por debajo del objetivo, es lo que vamos a trabajar.</p> : null}
        </section>
      ) : null}

      {/* ---------------- detalle de sesiones: opcional (si queda abierto, sale en el PDF) */}
      {r.sessions.length ? (
        <details className="rp-section rp-details">
          <summary className="rp-details-sum">Detalle sesión por sesión (esfuerzo, minutos y comentarios)</summary>
          <SessionTable report={r} today={today} />
        </details>
      ) : null}

      <CoachNote storageKey={`informe-nota:${athlete.name}:${r.month}`} signature={coachName} />

      <footer className="rp-foot">
        <span>Fitness Approach · Informe de {label}</span>
        <span>Generado el {dayMonth(today)}/{today.slice(0, 4)}{coachName ? ` · ${coachName}` : ""}</span>
      </footer>
    </article>
  );
}

function SessionTable({ report: r, today }: { report: Report; today: string }) {
  const rows = r.sessions;
  if (!rows.length) return <p className="rp-small">No tuvo sesiones programadas este mes.</p>;
  return (
    <table className="rp-table">
      <thead>
        <tr>
          <th>Fecha</th>
          <th>Sesión</th>
          <th>Estado</th>
          <th className="rp-right">Esfuerzo</th>
          <th className="rp-right">Min.</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((x, i) => {
          const st = sessionLabel(x, today);
          return (
            <tr key={i}>
              <td className="rp-nowrap">{shortDate(x.date)}</td>
              <td>
                {x.name}
                {x.comment ? <p className="rp-comment">«{x.comment}»</p> : null}
              </td>
              <td>
                <span className={`rp-status rp-st-${statusKey(x, today)}`}>{st}</span>
              </td>
              <td className="rp-right rp-num">{x.session_rpe ? `${x.session_rpe}/10` : "—"}</td>
              <td className="rp-right rp-num">{x.duration_min ?? "—"}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
