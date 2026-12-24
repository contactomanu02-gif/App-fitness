import type { SupabaseClient } from "@supabase/supabase-js";
import { Award, BarChart3, CalendarCheck, CircleHelp, Clock, Dumbbell, Flame, Lock, TrendingDown, TrendingUp, Trophy, XCircle } from "lucide-react";
import type { Database } from "@/lib/database.types";
import { Card } from "@/components/ui/card";
import { BarChart, LineChart } from "@/components/charts/simple-charts";
import { addDays, mondayOf, shiftMonth, todayISO, tzOf } from "@/lib/dates";
import { weeklyCompliance } from "@/lib/adherence";
import { CHALLENGES_END, type ChallengeStep } from "@/lib/shared/challenges";
import {
  challengeShare,
  improvedThisMonth,
  levelOf,
  liftTrends,
  monthScore,
  fmtKg,
  monthStart,
  sessionStats,
} from "@/lib/progress";
import { achievements, countable, fireSummary, tournamentWeeks, type Badge } from "@/lib/streak";
import { Flame as FireFlame } from "./fire";
import { cn } from "@/lib/utils";

type DB = SupabaseClient<Database>;

const monthName = (m: string, opts: Intl.DateTimeFormatOptions = { month: "long" }) =>
  new Intl.DateTimeFormat("es-AR", { ...opts, timeZone: "UTC" }).format(new Date(`${m.slice(0, 7)}-15T12:00:00Z`));

/** Carga y calcula todo el progreso de un alumno. Lo usan la app del alumno y el panel del entrenador. */
export async function loadProgress(supabase: DB, athlete: { id: string; org_id: string; timezone?: string | null }, opts: { justClosed?: string } = {}) {
  const today = todayISO(undefined, tzOf(athlete));
  const thisMonth = monthStart(today);
  const firstMonth = `${shiftMonth(thisMonth.slice(0, 7), -5)}-01`;
  const [{ data: sessions }, { data: lifts }, { data: challenges }, { data: comps }, { data: extras, count: extrasTotal }] = await Promise.all([
    supabase
      .from("scheduled_workouts")
      .select("id, date, status, duration_min, session_rpe")
      .eq("athlete_id", athlete.id)
      .gte("date", addDays(mondayOf(today), -7 * 53))
      .lte("date", addDays(mondayOf(today), 6)) // la semana entera, para saber cuántas faltan
      .order("date"),
    supabase.from("lift_records").select("month, lift, weight_kg, reps").eq("athlete_id", athlete.id).order("month"),
    supabase.from("challenges").select("id, month, points, steps").eq("org_id", athlete.org_id).gte("month", firstMonth).lte("month", thisMonth),
    // Torneos: esas semanas no cortan la racha y registrar es opcional.
    supabase
      .from("calendar_events")
      .select("start_date, end_date")
      .eq("athlete_id", athlete.id)
      .eq("kind", "torneo")
      .gte("end_date", addDays(mondayOf(today), -7 * 53))
      .lte("start_date", addDays(mondayOf(today), 6)),
    // Rutinas Express: las últimas y cuántas hizo en total.
    supabase
      .from("express_logs")
      .select("id, name, express, minutes, done_on", { count: "exact" })
      .eq("athlete_id", athlete.id)
      .order("done_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(60),
  ]);
  const express = { total: extrasTotal ?? 0, month: (extras ?? []).filter((e) => e.done_on >= thisMonth).length, recent: (extras ?? []).slice(0, 5) };
  const torneos = tournamentWeeks(comps ?? []);
  const { data: logs } = challenges?.length
    ? await supabase.from("challenge_logs").select("challenge_id").eq("athlete_id", athlete.id).in("challenge_id", challenges.map((c) => c.id))
    : { data: [] as { challenge_id: string }[] };

  const rows = sessions ?? [];
  // Semanas de torneo: registrar es opcional; lo no hecho no cuenta como falta.
  const counted = countable(rows, torneos);
  const liftRows = (lifts ?? []).map((l) => ({ ...l, weight_kg: Number(l.weight_kg) }));
  const doneBy = new Map<string, number>();
  for (const l of logs ?? []) doneBy.set(l.challenge_id, (doneBy.get(l.challenge_id) ?? 0) + 1);
  const chs = (challenges ?? []).map((c) => ({ ...c, steps: c.steps as ChallengeStep[] }));

  const scoreFor = (month: string) => {
    const end = month === thisMonth ? today : addDays(`${shiftMonth(month.slice(0, 7), 1)}-01`, -1);
    const s = sessionStats(counted.filter((r) => r.date >= month && r.date <= end), today);
    const share = challengeShare(chs.filter((c) => c.month === month && month < CHALLENGES_END), doneBy);
    const loaded = liftRows.some((l) => l.month === month);
    return { ...monthScore({ sessionPct: s.pct, challengeFraction: share.fraction, liftsLoaded: loaded, liftsImproved: improvedThisMonth(liftRows, month) }), stats: s, share, loaded };
  };

  const current = scoreFor(thisMonth);
  const history = Array.from({ length: 6 }, (_, i) => `${shiftMonth(thisMonth.slice(0, 7), i - 5)}-01`).map((m) => ({ month: m, ...scoreFor(m) }));
  const all = sessionStats(counted, today);
  const trends = liftTrends(liftRows);
  const finishedAll = challengeShare(chs, doneBy).finished;
  const badgesFor = (list: typeof rows, f: ReturnType<typeof fireSummary>) => {
    const s = sessionStats(list, today);
    return achievements({
      doneTotal: s.done + s.partial,
      bestStreak: f.best,
      perfectWeeks: f.perfectWeeks,
      challengesFinished: finishedAll,
      expressTotal: express.total,
      anyLiftImproved: trends.some((t) => (t.change ?? 0) > 0),
      liftsThisMonth: current.loaded,
    });
  };
  const fire = fireSummary(rows, today, torneos);
  const badges = badgesFor(rows, fire);
  // Cómo estaba todo antes de registrar la última sesión: para festejar la semana cumplida y los logros nuevos.
  let before: { fire: typeof fire; badges: Badge[] } | null = null;
  if (opts.justClosed && rows.some((r) => r.id === opts.justClosed)) {
    const prev = rows.map((r) => (r.id === opts.justClosed ? { ...r, status: "planned" } : r));
    const f = fireSummary(prev, today, torneos);
    before = { fire: f, badges: badgesFor(prev, f) };
  }
  return { today, thisMonth, current, history, all, streak: fire.streak, bestStreak: fire.best, fire, before, weeks: weeklyCompliance(rows, today, 8, torneos), trends, badges, liftRows, express };
}

export type Progress = Awaited<ReturnType<typeof loadProgress>>;

const PART_LOOK: Record<string, { ring: string; chip: string; Icon: typeof Flame }> = {
  sessions: { ring: "stroke-[#ff3b3f]", chip: "bg-[#ff3b3f]", Icon: Dumbbell },
  lifts: { ring: "stroke-amber-400", chip: "bg-amber-400", Icon: BarChart3 },
};

/** Anillos, uno adentro del otro: cada parte del puntaje se «cierra» al completarse. */
function ScoreRings({ parts, score, month }: { parts: Progress["current"]["parts"]; score: number; month: string }) {
  const size = 150;
  const stroke = 11;
  const gap = 4;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Puntaje ${score} de 100`} className="-rotate-90">
        {parts.map((part, i) => {
          const r = size / 2 - stroke / 2 - i * (stroke + gap);
          const c = 2 * Math.PI * r;
          const v = part.max ? part.points / part.max : 0;
          return (
            <g key={part.key}>
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-white/12" />
              {v > 0 ? (
                <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} className={cn(PART_LOOK[part.key]?.ring ?? "stroke-white", "transition-[stroke-dasharray] duration-700")} />
              ) : null}
            </g>
          );
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center leading-none" aria-hidden>
        <span>
          <span className="block font-display text-[40px] font-extrabold tabular-nums">{score}</span>
          <span className="text-[10px] font-semibold tracking-widest uppercase opacity-70">{month}</span>
        </span>
      </div>
    </div>
  );
}

export function ScoreHero({ p, name }: { p: Progress; name?: string }) {
  const level = levelOf(p.current.score);
  return (
    <Card className="notch-lg hero-brand relative overflow-hidden border-transparent p-5 text-white">
      <div className="relative flex items-center justify-between gap-3">
        <p className="kicker text-[#ff3b3f]">Puntaje de {monthName(p.thisMonth)}</p>
        <span className="shrink-0 -rotate-3 rounded-[3px] bg-white/10 px-2 py-1 font-condensed text-[11px] font-bold tracking-wider uppercase">
          {level.label}
          <span className="sr-only">. {name ? `${name}, así` : "Así"} venís este mes.</span>
        </span>
      </div>
      <div className="relative mt-3 flex items-center gap-4">
        <ScoreRings parts={p.current.parts} score={p.current.score} month={monthName(p.thisMonth, { month: "short" })} />
        <ul className="min-w-0 flex-1 space-y-3">
          {p.current.parts.map((part) => {
            const look = PART_LOOK[part.key];
            return (
              <li key={part.key} className="flex items-center gap-2" title={part.label}>
                <span className={cn("h-3 w-3 shrink-0 -skew-x-[12deg] rounded-[2px]", look?.chip)} aria-hidden />
                {look ? <look.Icon size={15} className="shrink-0 text-white/70" aria-hidden /> : null}
                <span className="sr-only">{part.label}:</span>
                <span className="font-display text-[22px] leading-none font-extrabold tabular-nums">{part.points}</span>
                <span className="text-xs text-white/50 tabular-nums">/{part.max}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <details className="group relative mt-3 text-xs text-white/70">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-white/60 [&::-webkit-details-marker]:hidden">
          <CircleHelp size={14} aria-hidden /> ¿Cómo se calcula?
        </summary>
        <p className="mt-2 leading-relaxed">
          <span className="text-[#ff3b3f]">Rojo:</span> entrenamientos del mes (hasta 80, una sesión a medias suma la mitad). <span className="text-amber-400">Amarillo:</span> control de pesos (hasta 20: la mayor parte por cargarlo y el resto si mejoraste algún básico). Las Rutinas Express son un extra y no cambian el puntaje.
        </p>
      </details>
    </Card>
  );
}

function Stat({ icon: Icon, value, label, sub, tone }: { icon: typeof Flame; value: string | number; label: string; sub?: string; tone: string }) {
  return (
    <div className="rounded-xl border border-border bg-card px-2 py-3 text-center" title={sub}>
      <Icon size={18} strokeWidth={2.5} className={cn("mx-auto", tone)} aria-hidden />
      <p className="mt-1 font-display text-[26px] leading-none font-extrabold tabular-nums">{value}</p>
      <p className="mt-1 text-[10px] leading-tight text-muted-fg">{label}</p>
      {sub ? <span className="sr-only">{sub}</span> : null}
    </div>
  );
}

/** Curvita del máximo estimado mes a mes (sin ejes: el número grande al lado dice cuánto). */
function Spark({ values, up }: { values: number[]; up: boolean | null }) {
  const W = 96;
  const H = 30;
  if (values.length < 2) return <span className="block h-[30px] w-24" aria-hidden />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (W - 6) + 3, max === min ? H / 2 : H - 4 - ((v - min) / (max - min)) * (H - 8)]);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const [lx, ly] = pts.at(-1)!;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden className={cn("shrink-0", up === false ? "text-danger" : "text-accent")}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={3.5} fill="currentColor" />
    </svg>
  );
}

export function ProgressView({ p, liftsSlot, coach }: { p: Progress; liftsSlot?: React.ReactNode; coach?: boolean }) {
  const m = p.current.stats;
  const faltas = m.skipped + m.missed;
  const got = p.badges.filter((b) => b.got).length;
  const charts = p.trends.filter((t) => t.points.length > 1);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-2" data-testid="numeros-mes">
        <Stat icon={CalendarCheck} value={m.pct === null ? "—" : `${m.pct}%`} label="Cumplimiento" sub={m.total ? `${m.done + m.partial} de ${m.total} sesiones del mes` : "Sin sesiones este mes"} tone="text-success" />
        <Stat icon={Flame} value={p.fire.perfectWeeks} label="Semanas perfectas" sub="con todas las sesiones hechas" tone="text-accent" />
        <Stat icon={XCircle} value={faltas} label="Faltas del mes" sub={faltas ? `${m.skipped} no ${coach ? "pudo" : "pudiste"} · ${m.missed} sin registrar` : "¡Ninguna!"} tone="text-warn" />
        <Stat icon={Clock} value={`${m.minutes}'`} label="Minutos" sub={m.avgRpe ? `entrenados · esfuerzo medio ${m.avgRpe}/10` : "entrenados este mes"} tone="text-info" />
      </div>

      <Card className="p-4">
        <h2 className="kicker text-accent">Fuerza · máximo estimado</h2>
        <span className="sr-only">Control mensual de sentadilla, press de banca y jalón al pecho.</span>
        <ul className="mt-2 divide-y divide-border">
          {p.trends.map((t) => (
            <li key={t.lift} className="flex items-center gap-3 py-3">
              <span className="w-[86px] shrink-0 text-[15px] leading-tight font-semibold">{t.label}</span>
              <span className="flex min-w-0 flex-1 justify-center">
                <Spark values={t.points.map((x) => x.e1rm)} up={t.change === null ? null : t.change >= 0} />
              </span>
              {t.last ? (
                <span className="shrink-0 text-right" title={`${fmtKg(t.last.kg)} kg x ${t.last.reps} · ${monthName(t.last.month, { month: "short" })}`}>
                  <span className="block font-display text-[26px] leading-none font-extrabold tabular-nums">
                    {fmtKg(t.last.e1rm)}
                    <span className="ml-0.5 text-xs font-semibold text-muted-fg">kg</span>
                  </span>
                  <span className="sr-only">
                    Máx. estimado · último control {fmtKg(t.last.kg)} kg x {t.last.reps}
                  </span>
                  {t.change !== null ? (
                    <span className={cn("mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums", t.change > 0 ? "text-success" : t.change < 0 ? "text-danger" : "text-muted-fg")}>
                      {t.change >= 0 ? <TrendingUp size={12} aria-hidden /> : <TrendingDown size={12} aria-hidden />}
                      {`${t.change > 0 ? "+" : ""}${fmtKg(t.change)} kg (${t.changePct! > 0 ? "+" : ""}${t.changePct}%)`}
                    </span>
                  ) : (
                    <span className="mt-0.5 block text-[11px] text-muted-fg">1er control</span>
                  )}
                </span>
              ) : (
                <span className="shrink-0 text-sm text-muted-fg">Sin datos</span>
              )}
            </li>
          ))}
        </ul>
        {charts.length ? (
          <details className="mt-1">
            <summary className="cursor-pointer text-sm font-medium text-accent">Ver los gráficos mes a mes</summary>
            <div className="mt-3 space-y-4">
              {charts.map((t) => (
                <div key={t.lift}>
                  <p className="mb-1 text-sm font-medium">{t.label}: máximo estimado por mes</p>
                  <LineChart
                    data={t.points.map((x) => ({ label: monthName(x.month, { month: "short" }), value: x.e1rm, detail: `${fmtKg(x.kg)} kg x ${x.reps} (máx. est. ${fmtKg(x.e1rm)} kg)` }))}
                    unit=" kg"
                    label={`Evolución de ${t.label}`}
                    valueLabel="Máx. estimado"
                  />
                </div>
              ))}
            </div>
          </details>
        ) : null}
        {liftsSlot ? <div className="mt-3">{liftsSlot}</div> : null}
      </Card>

      <Card className="p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="kicker text-accent">Logros</h2>
          <span className="font-display text-xl font-extrabold tabular-nums" aria-label={`${got} de ${p.badges.length} desbloqueados`}>
            {got}/{p.badges.length}
          </span>
        </div>
        <ul className="mt-3 grid grid-cols-4 gap-x-2 gap-y-3 min-[420px]:grid-cols-5">
          {p.badges.map((b) => (
            <BadgeItem key={b.key} b={b} />
          ))}
        </ul>
      </Card>

      <details className="rounded-2xl border border-border bg-card p-4">
        <summary className="cursor-pointer text-sm font-medium">Más gráficos: por semana y por mes</summary>
        <div className="mt-3 space-y-5">
          <div>
            <p className="mb-1 text-sm font-medium">Cumplimiento por semana · últimas 8</p>
            <BarChart
              data={p.weeks.map((w) => ({ label: `${Number(w.start.slice(8))}/${Number(w.start.slice(5, 7))}`, value: w.pct, detail: w.due ? `${w.pct}% · ${w.done} de ${w.due}${w.torneo ? " · torneo" : ""}` : w.torneo ? "Semana de torneo (opcional)" : "Sin sesiones" }))}
              unit="%"
              label="Cumplimiento semanal"
              valueLabel="Cumplimiento"
            />
          </div>
          <div>
            <p className="mb-1 text-sm font-medium">Puntaje por mes</p>
            <BarChart
              data={p.history.map((h) => { const empty = h.month !== p.thisMonth && !h.stats.total && h.share.fraction === null; return { label: monthName(h.month, { month: "short" }), value: empty ? null : h.score, detail: empty ? "Sin entrenamientos" : `${h.score} puntos` }; })}
              label="Puntaje por mes"
              valueLabel="Puntaje"
            />
          </div>
          <p className="text-xs text-muted-fg">En total {p.all.done + p.all.partial} sesiones hechas en el último año.</p>
        </div>
      </details>
    </div>
  );
}

const BADGE_ICON = { medal: Award, trophy: Trophy, strength: Dumbbell } as const;

/** Medalla redonda con su nombre corto abajo; la explicación queda en el título (se lee al tocarla o pasar el mouse). */
export function BadgeItem({ b }: { b: Badge }) {
  const Icon = b.kind === "fire" ? null : BADGE_ICON[b.kind];
  const pct = !b.got && b.goal > 1 ? (b.cur / b.goal) * 100 : 0;
  return (
    <li className="flex flex-col items-center text-center" title={`${b.label}: ${b.hint}${!b.got && b.goal > 1 ? ` (${b.cur}/${b.goal})` : ""}`}>
      <span className="relative grid h-14 w-14 place-items-center">
        {pct > 0 ? (
          <svg width={56} height={56} viewBox="0 0 56 56" aria-hidden className="absolute inset-0 -rotate-90">
            <circle cx={28} cy={28} r={26} fill="none" strokeWidth={3} className={b.kind === "fire" ? "stroke-orange-500" : "stroke-accent"} strokeDasharray={`${(2 * Math.PI * 26 * pct) / 100} 999`} strokeLinecap="round" />
          </svg>
        ) : null}
        <span className={cn("grid h-12 w-12 place-items-center rounded-full", b.got ? (b.kind === "fire" ? "bg-[#0b0b0b] text-white" : "bg-accent text-accent-fg") : "bg-muted text-muted-fg")}>
          {b.kind === "fire" ? <FireFlame size={22} heat={b.got ? Math.min(5, 1 + Math.floor(Math.log2(Math.max(1, b.goal)))) : 0} still={!b.got} /> : b.got && Icon ? <Icon size={20} aria-hidden /> : <Lock size={16} aria-hidden />}
        </span>
      </span>
      <span className={cn("mt-1 block text-[10px] leading-tight font-semibold", b.got ? "" : "text-muted-fg")}>{b.label}</span>
      <span className="sr-only">
        {b.got ? "Desbloqueado. " : "Bloqueado. "}
        {b.hint}
        {!b.got && b.goal > 1 ? ` ${b.cur}/${b.goal}` : ""}
      </span>
    </li>
  );
}
