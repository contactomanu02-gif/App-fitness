import Link from "@/components/link";
import { notFound } from "next/navigation";
import { Bandage, Check, ChevronLeft, Gauge, Trophy } from "lucide-react";
import { Ring } from "@/components/ui/ring";
import { requireStaff } from "@/lib/session";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { BarChart, LineChart } from "@/components/charts/simple-charts";
import { addDays, mondayOf, shortDate, todayISO, tzOf } from "@/lib/dates";
import { adherence, weeklyCompliance } from "@/lib/adherence";
import { isOptional, tournamentWeeks } from "@/lib/streak";
import { SCHEDULE_STATUS } from "@/lib/calendar";
import { labelOf } from "@/lib/athletes";
import { cn, fullName } from "@/lib/utils";
import { ExercisePicker } from "./exercise-picker";
import { FEELS, mergeMaxes, ownMaxes } from "@/lib/intensity";
import { testMaxes } from "@/lib/max-test";
import { fmtKg } from "@/lib/progress";
import { loadWeeklyLoad } from "@/lib/weekly-load-data";
import { WeeklyLoadCard } from "@/components/charts/weekly-load-card";

export const metadata = { title: "Seguimiento" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ej?: string }> }) {
  const { id } = await params;
  const { ej } = await searchParams;
  const { supabase, org } = await requireStaff();
  // Se busca con la fecha de Argentina (+1 día por si el alumno vive más al este); después «hoy» es el del alumno.
  const arToday = todayISO();
  const upTo = addDays(arToday, 1);
  const firstMonday = addDays(mondayOf(arToday), -7 * 11);
  const from = firstMonday;

  const [{ data: athlete }, { data: rows }, { data: logs }, { data: maxLogs }, { data: tests }, load, { data: comps }] = await Promise.all([
    supabase.from("athletes").select("id, first_name, last_name, timezone").eq("id", id).eq("org_id", org.id).maybeSingle(),
    supabase
      .from("scheduled_workouts")
      .select("id, workout_id, date, status, session_rpe, duration_min, comment, pain, pain_area, pain_level, workouts(name)")
      .eq("athlete_id", id)
      .gte("date", from)
      .lte("date", upTo)
      .order("date"),
    supabase
      .from("set_logs")
      .select("exercise_id, reps, load_kg, scheduled_workouts!inner(date), exercises(name)")
      .eq("athlete_id", id)
      .gte("scheduled_workouts.date", from),
    supabase
      .from("set_logs")
      .select("exercise_id, est_max_kg, load_kg, logged_at, feel, exercises(name)")
      .eq("athlete_id", id)
      .not("est_max_kg", "is", null)
      .order("logged_at", { ascending: false })
      .limit(400),
    supabase.from("max_test_results").select("exercise_id, weight_kg, reps, est_max_kg, max_tests(tested_on), exercises(name)").eq("athlete_id", id),
    loadWeeklyLoad(supabase, id, arToday),
    // Semanas de torneo: registrar es opcional (lo no hecho no es falta ni se pinta en rojo).
    supabase.from("calendar_events").select("start_date, end_date").eq("athlete_id", id).eq("kind", "torneo").gte("end_date", from).lte("start_date", upTo),
  ]);
  if (!athlete) notFound();
  const today = todayISO(undefined, tzOf(athlete));
  const list = (rows ?? []).filter((r) => r.date <= today);
  const torneos = tournamentWeeks(comps ?? []);
  const optional = (r: { date: string; status: string }) => isOptional(r, torneos);
  const weeks = weeklyCompliance(list, today, 8, torneos);
  const last14 = adherence(list, addDays(today, -13), today, today, torneos);
  const closed = list.filter((r) => r.status === "done" || r.status === "partial");
  const rpeSeries = closed.filter((r) => r.session_rpe !== null).slice(-16);

  // Ejercicios con cargas registradas y su evolución (carga máxima por sesión)
  const exNames = new Map<string, string>();
  for (const l of logs ?? []) if (l.load_kg !== null && l.exercises) exNames.set(l.exercise_id, l.exercises.name);
  const exercises = [...exNames.entries()].map(([v, label]) => ({ v, label })).sort((a, b) => a.label.localeCompare(b.label, "es"));
  const selected = ej && exNames.has(ej) ? ej : exercises[0]?.v;
  const byDate = new Map<string, { max: number; reps: number | null }>();
  for (const l of logs ?? []) {
    if (l.exercise_id !== selected || l.load_kg === null) continue;
    const d = l.scheduled_workouts.date;
    const kg = Number(l.load_kg);
    const cur = byDate.get(d);
    if (!cur || kg > cur.max) byDate.set(d, { max: kg, reps: l.reps });
  }
  const loadSeries = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b));
  // Máximo estimado de cada ejercicio con los kilos que anota al cerrar: de ahí salen sus kilos sugeridos.
  const own = mergeMaxes(testMaxes(tests ?? []), ownMaxes(maxLogs ?? []));
  const feelOf = new Map<string, string | null>();
  for (const l of maxLogs ?? []) if (!feelOf.has(l.exercise_id)) feelOf.set(l.exercise_id, l.feel);
  const maxList = Object.entries(own)
    .map(([exId, m]) => ({ exId, ...m, feel: feelOf.get(exId) ?? null }))
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "es"));
  // Mapa de 12 semanas: una columna por semana, una fila por día.
  const byDay = new Map<string, typeof list>();
  for (const r of list) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  const avgRpe = rpeSeries.length ? (rpeSeries.reduce((s, r) => s + (r.session_rpe ?? 0), 0) / rpeSeries.length).toFixed(1) : "—";
  const painCount = list.filter((r) => r.pain).length;
  const recent = [...list].reverse().filter((r) => r.status !== "planned" || r.date < today).slice(0, 12);

  return (
    <div>
      <Link href={`/panel/alumnos/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
        <ChevronLeft size={16} /> {fullName(athlete)}
      </Link>
      <h1 className="mt-2 text-3xl">Seguimiento</h1>
      <p className="sr-only">Últimas 12 semanas de {athlete.first_name}.</p>

      <div className="mt-4 grid grid-cols-4 gap-2" data-testid="numeros-seguimiento">
        <Card className="flex flex-col items-center px-1 py-3 text-center">
          <Ring value={last14.pct ?? 0} size={40} stroke={5} tone="stroke-emerald-500" />
          <p className="mt-1 font-display text-[24px] leading-none font-extrabold tabular-nums">{last14.pct === null ? "—" : `${last14.pct}%`}</p>
          <p className="mt-1 text-[10px] leading-tight text-muted-fg">14 días<span className="sr-only">: </span><br />{last14.done} de {last14.due} sesiones</p>
        </Card>
        <Card className="flex flex-col items-center px-1 py-3 text-center">
          <Check size={22} strokeWidth={3} className="text-emerald-600" aria-hidden />
          <p className="mt-1 font-display text-[24px] leading-none font-extrabold tabular-nums">{closed.length}</p>
          <p className="mt-1 text-[10px] leading-tight text-muted-fg">hechas en 12 semanas</p>
        </Card>
        <Card className="flex flex-col items-center px-1 py-3 text-center">
          <Gauge size={22} className="text-amber-500" aria-hidden />
          <p className="mt-1 font-display text-[24px] leading-none font-extrabold tabular-nums">{avgRpe}</p>
          <p className="mt-1 text-[10px] leading-tight text-muted-fg">esfuerzo medio (últimas {rpeSeries.length})</p>
        </Card>
        <Card className={cn("flex flex-col items-center px-1 py-3 text-center", painCount && "border-accent/30 bg-accent-soft")}>
          <Bandage size={22} className={painCount ? "text-danger" : "text-muted-fg"} aria-hidden />
          <p className={cn("mt-1 font-display text-[24px] leading-none font-extrabold tabular-nums", painCount && "text-danger")}>{painCount}</p>
          <p className="mt-1 text-[10px] leading-tight text-muted-fg">con dolor</p>
        </Card>
      </div>

      <Card className="mt-3 p-4" data-testid="mapa-12-semanas">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="kicker text-accent">12 semanas</h2>
          <ul className="flex gap-2.5 text-[11px] text-muted-fg" aria-label="Colores">
            {[
              ["bg-emerald-600", "hizo"],
              ["bg-amber-400", "parte"],
              ["bg-accent", "faltó"],
              ["border border-dashed border-muted-fg bg-transparent", "le toca"],
            ].map(([c, l]) => (
              <li key={l} className="flex items-center gap-1">
                <span className={cn("h-2.5 w-2.5 rounded-[2px]", c)} aria-hidden />
                {l}
              </li>
            ))}
            {torneos.size ? (
              <li className="flex items-center gap-1">
                <Trophy size={11} className="text-amber-500" aria-hidden />
                torneo (opcional)
              </li>
            ) : null}
          </ul>
        </div>
        <div className="mt-3 grid grid-cols-[14px_repeat(12,minmax(0,1fr))] gap-[3px]">
          {["L", "M", "M", "J", "V", "S", "D"].map((d, row) => (
            <div key={row} className="contents">
              <span className="self-center text-[10px] font-bold text-muted-fg" aria-hidden>{d}</span>
              {Array.from({ length: 12 }, (_, w) => {
                const date = addDays(firstMonday, w * 7 + row);
                const day = byDay.get(date) ?? [];
                const st = day.length
                  ? day.every((r) => r.status === "done")
                    ? "done"
                    : day.some((r) => r.status === "done" || r.status === "partial")
                      ? "partial"
                      : day.some((r) => r.status === "skipped") || date < today
                        ? day.every(optional)
                          ? "torneo"
                          : "miss"
                        : "next"
                  : date > today
                    ? "future"
                    : "none";
                const tone = { done: "bg-emerald-600", partial: "bg-amber-400", miss: "bg-accent", torneo: "bg-muted", next: "border border-dashed border-muted-fg", future: "bg-muted/50", none: "bg-muted" }[st];
                const pain = day.some((r) => r.pain);
                return (
                  <span
                    key={w}
                    className={cn("relative h-5 rounded-[2px] sm:h-6", tone, date === today && "outline-2 outline-offset-1 outline-fg")}
                    title={`${shortDate(date)}${day.length ? `: ${day.map((r) => `${r.workouts?.name ?? "Sesión"} (${r.status === "planned" ? (date < today ? (optional(r) ? "torneo, opcional" : "sin registrar") : "pendiente") : labelOf(SCHEDULE_STATUS, r.status).toLowerCase()})`).join(", ")}` : ""}${pain ? " · con dolor" : ""}`}
                  >
                    {st === "torneo" ? <Trophy size={11} className="absolute inset-0 m-auto text-amber-500" aria-hidden /> : null}
                    {pain ? <span className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-white" aria-hidden /> : null}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </Card>

      <WeeklyLoadCard className="mt-4" weeks={load.weeks} warnings={load.warnings} />

      <Card className="mt-4">
        <CardHeader title="Últimas sesiones" />
        {recent.length ? (
          <ul className="divide-y divide-border border-t border-border">
            {recent.map((r) => (
              <li key={r.id}>
                <Link href={`/panel/rutinas/sesion/${r.workout_id}`} className="block px-5 py-3 hover:bg-muted/60">
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate font-medium">{r.workouts?.name}</p>
                    <Badge tone={optional(r) ? "neutral" : r.status === "planned" ? "warn" : r.status === "skipped" ? "warn" : "accent"}>
                      {r.status === "planned" ? (optional(r) ? "Torneo · opcional" : "Sin registrar") : labelOf(SCHEDULE_STATUS, r.status)}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-fg">
                    {[shortDate(r.date), r.duration_min ? `${r.duration_min} min` : null, r.session_rpe ? `esfuerzo ${r.session_rpe}/10` : null].filter(Boolean).join(" · ")}
                  </p>
                  {r.pain ? <p className="text-sm text-danger">Dolor en {r.pain_area} ({r.pain_level}/10)</p> : null}
                  {r.comment ? <p className="mt-0.5 text-sm">“{r.comment}”</p> : null}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-fg">Todavía no hay sesiones pasadas.</p>
        )}
      </Card>
      <Card className="mt-4">
        <CardHeader title="Evolución de cargas" subtitle="Carga más alta registrada en cada sesión" />
        <div className="px-4 pb-4">
          {exercises.length ? (
            <>
              <ExercisePicker options={exercises} value={selected!} />
              {loadSeries.length >= 2 ? (
                <LineChart
                  label={`Carga máxima de ${exNames.get(selected!)}`}
                  valueLabel="Carga"
                  unit=" kg"
                  data={loadSeries.map(([d, v]) => ({ label: shortDate(d).split(" ")[1], value: v.max, detail: `${v.max} kg${v.reps ? ` × ${v.reps}` : ""}` }))}
                />
              ) : (
                <p className="py-6 text-center text-sm text-muted-fg">
                  Una sola sesión registrada con {exNames.get(selected!)}: {loadSeries[0]?.[1].max} kg. La curva aparece desde la segunda.
                </p>
              )}
            </>
          ) : (
            <p className="py-6 text-center text-sm text-muted-fg">Cuando el alumno anote los kilos al terminar sus sesiones, vas a ver acá cómo evolucionan.</p>
          )}
        </div>
      </Card>

      <Card className="mt-4" data-testid="maximos-estimados">
        <CardHeader
          title="Máximos estimados"
          subtitle="Lo más nuevo entre tu test de máximos y los kilos que anota al terminar una sesión (se le pide una vez por mes por ejercicio). Con esto la app le sugiere los kilos de cada %."
          action={<Link href={`/panel/alumnos/${id}/maximos`} className="text-sm text-accent hover:underline">Test de máximos</Link>}
        />
        {maxList.length ? (
          <ul className="divide-y divide-border border-t border-border">
            {maxList.map((m) => (
              <li key={m.exId} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.name}</p>
                  <p className="text-sm text-muted-fg">
                    {m.source === "test" ? `Test: ${fmtKg(m.kg)} kg × ${m.reps ?? 1} el ${shortDate(m.date).split(" ")[1]}` : `Usó ${fmtKg(m.kg)} kg el ${shortDate(m.date).split(" ")[1]}`}
                    {m.feel && m.source !== "test" ? ` · le quedó ${FEELS.find((f) => f.v === m.feel)?.label.toLowerCase() ?? m.feel}` : ""}
                  </p>
                </div>
                <p className="shrink-0 font-display text-2xl leading-none font-extrabold tabular-nums">{fmtKg(m.max)} kg</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-fg">Cargale el test de máximos o, cuando {athlete.first_name} anote los kilos al terminar una sesión con %, vas a ver acá su máximo en cada ejercicio.</p>
        )}
      </Card>

      <details className="mt-4 rounded-2xl border border-border bg-card p-4">
        <summary className="cursor-pointer text-sm font-medium">Más gráficos: cumplimiento y esfuerzo por semana</summary>
      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Cumplimiento semanal" subtitle="Sesiones hechas sobre las agendadas hasta hoy" />
          <div className="px-4 pb-4">
            <BarChart
              label="Cumplimiento semanal"
              valueLabel="Cumplimiento"
              unit="%"
              data={weeks.map((w) => ({ label: shortDate(w.start).split(" ")[1], value: w.pct, detail: w.pct === null ? (w.torneo ? "Semana de torneo (opcional)" : "Sin sesiones") : `${w.pct}% (${w.done} de ${w.due})${w.torneo ? " · torneo" : ""}` }))}
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Esfuerzo por sesión" subtitle="Lo que marca el alumno al terminar (1 a 10)" />
          <div className="px-4 pb-4">
            {rpeSeries.length >= 2 ? (
              <LineChart
                label="Esfuerzo por sesión"
                valueLabel="Esfuerzo"
                min={0}
                max={10}
                data={rpeSeries.map((r) => ({ label: shortDate(r.date).split(" ")[1], value: r.session_rpe, detail: `${r.session_rpe}/10 · ${r.workouts?.name ?? ""}` }))}
              />
            ) : (
              <p className="py-8 text-center text-sm text-muted-fg">Aparece cuando cierre al menos dos sesiones.</p>
            )}
          </div>
        </Card>
      </div>

      </details>
    </div>
  );
}
