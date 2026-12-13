import Link from "@/components/link";
import { Check, ChevronRight, Clock, Dumbbell, Gauge, Lightbulb, Play, Plus, TriangleAlert, Trophy, X } from "lucide-react";
import { requireAthlete } from "@/lib/session";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Ring } from "@/components/ui/ring";
import { ScrollTop } from "@/components/scroll-top";
import { DAYS, labelOf } from "@/lib/athletes";
import { addDays, longDate, mondayOf, todayISO } from "@/lib/dates";
import { SCHEDULE_STATUS } from "@/lib/calendar";
import { monthStart } from "@/lib/progress";
import { ensureMonthChallenges, monthChallenges } from "@/lib/progress-data";
import { loadProgress } from "@/components/progress/progress-view";
import { Flame as FireFlame, heatOf } from "@/components/progress/fire";
import { newlyUnlocked, tournamentWeeks } from "@/lib/streak";
import { WeekGap, type GapDay, type GapWeek } from "@/components/session/week-gap";
import { SessionExtras } from "@/components/session/session-extras";
import type { Progress } from "@/components/progress/progress-view";
import { ChallengesFold } from "@/components/progress/challenges-fold";
import { Stars } from "@/components/stars";
import { PushToggle } from "@/components/push-toggle";
import { STEP_LABEL, kitHeadline, kitVisible, type KitStep } from "@/lib/tournament";

export const metadata = { title: "Hoy" };

export default async function Page({ searchParams }: { searchParams: Promise<{ bienvenida?: string; listo?: string; s?: string }> }) {
  const { bienvenida, listo, s: closedId } = await searchParams;
  const { athlete, supabase } = await requireAthlete();
  const hour = Number(new Intl.DateTimeFormat("es-AR", { hour: "numeric", hour12: false, timeZone: "America/Argentina/Buenos_Aires" }).format(new Date()));
  const greeting = hour < 13 ? "Buen día" : hour < 20 ? "Buenas tardes" : "Buenas noches";
  const coach = athlete.organizations?.name ?? "tu entrenador";

  const today = todayISO();
  const monday = mondayOf(today);
  const sunday = addDays(monday, 6);
  const thisMonth = monthStart(today);
  await ensureMonthChallenges(athlete.org_id, thisMonth);
  const lookBack = addDays(today, -UNMARKED_DAYS);
  const [progress, challenges, { data: injuries }, { data: upcoming }, { data: weekEvents }, { data: nextComp }, { data: kits }, { data: lastWeek }, { data: recentComps }] = await Promise.all([
    loadProgress(supabase, athlete, { justClosed: listo && closedId ? closedId : undefined }),
    monthChallenges(supabase, athlete.org_id, athlete.id, thisMonth),
    supabase.from("injuries").select("id, body_area, status").eq("athlete_id", athlete.id).neq("status", "resuelta"),
    supabase
      .from("scheduled_workouts")
      .select("id, date, status, workouts(name, est_duration_min, intensity_pct, workout_items(id))")
      .eq("athlete_id", athlete.id)
      .gte("date", monday)
      .order("date")
      .limit(30),
    supabase
      .from("calendar_events")
      .select("id, kind, title, start_date, end_date, importance")
      .eq("athlete_id", athlete.id)
      .lte("start_date", sunday)
      .gte("end_date", today)
      .order("start_date"),
    supabase
      .from("calendar_events")
      .select("title, start_date, end_date, location, importance")
      .eq("athlete_id", athlete.id)
      .eq("kind", "torneo")
      .gte("end_date", today)
      .order("start_date")
      .limit(1)
      .maybeSingle(),
    supabase
      .from("competition_kits")
      .select("pre_days, pre_workout_id, day_workout_id, post_workout_id, tips, workout_ids, calendar_events(title, start_date, end_date, location)")
      .eq("athlete_id", athlete.id),
    // Lo que quedó sin marcar en los últimos días (al día siguiente ya no aparece como «Hoy»):
    // la semana pasada se trae acá; esta semana ya viene en «upcoming».
    supabase
      .from("scheduled_workouts")
      .select("id, date, status, workouts(name, est_duration_min)")
      .eq("athlete_id", athlete.id)
      .gte("date", mondayOf(lookBack))
      .lt("date", monday)
      .order("date"),
    supabase.from("calendar_events").select("start_date, end_date").eq("athlete_id", athlete.id).eq("kind", "torneo").gte("end_date", mondayOf(lookBack)).lte("start_date", today),
  ]);
  // En semanas de torneo registrar es opcional: no se le pide.
  const torneos = tournamentWeeks(recentComps ?? []);
  const recent = [...(lastWeek ?? []), ...(upcoming ?? [])];
  const unmarked = recent
    .filter((u) => u.status === "planned" && u.date >= lookBack && u.date < today && !torneos.has(mondayOf(u.date)))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((u) => ({ id: u.id, date: u.date, name: u.workouts?.name ?? "Entrenamiento", minutes: u.workouts?.est_duration_min ?? null, when: gapWhen(u.date, today) }));
  const gapWeek = unmarked.length ? weekOf(recent, unmarked[0].date, today) : null;
  // Si la tarjeta «¿La hiciste?» ya muestra esta semana, el cuadrito «Tu semana» sobra.
  const weekShown = !!unmarked.length && mondayOf(unmarked[0].date) === monday;
  const kit = (kits ?? [])
    .filter((k) => k.calendar_events && kitVisible(k.calendar_events, k.pre_days, today))
    .sort((a, b) => a.calendar_events!.start_date.localeCompare(b.calendar_events!.start_date))[0];
  const { data: kitSessions } = kit?.workout_ids.length
    ? await supabase.from("scheduled_workouts").select("id, date, status, workout_id").in("workout_id", kit.workout_ids).order("date")
    : { data: [] };
  const liftsDone = progress.liftRows.some((l) => l.month === thisMonth);
  const monthLabel = new Intl.DateTimeFormat("es-AR", { month: "long", timeZone: "UTC" }).format(new Date(`${thisMonth}T12:00:00Z`));
  const daysToComp = nextComp ? Math.round((new Date(`${nextComp.start_date}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 864e5) : null;
  const todays = (upcoming ?? []).filter((u) => u.date === today);
  const next = (upcoming ?? []).find((u) => u.date > today && u.status === "planned");
  const week = DAYS.map((d, i) => {
    const date = addDays(monday, i);
    const sessions = (upcoming ?? []).filter((u) => u.date === date);
    return { ...d, date, day: Number(date.slice(8)), today: date === today, sessions, done: sessions.length > 0 && sessions.every((x) => x.status === "done") };
  });

  const [y, m] = thisMonth.split("-").map(Number);
  const daysLeft = new Date(Date.UTC(y, m, 0)).getUTCDate() - Number(today.slice(8)) + 1;
  const challengeItems = challenges.map((c) => ({ id: c.id, title: c.title, icon: c.icon, points: c.points, steps: c.steps, done: c.done, doneToday: c.lastDay === today }));
  const f = progress.fire;
  // El modo torneo ya muestra la competencia: no repetirla abajo.
  const compInKit = !!(kit?.calendar_events && nextComp && kit.calendar_events.start_date === nextComp.start_date && kit.calendar_events.title === nextComp.title);

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3 pt-2">
        <div className="min-w-0">
          <p className="kicker text-muted-fg">{greeting}</p>
          <h1 className="truncate text-[34px]">{athlete.first_name}</h1>
        </div>
        {f.streak ? (
          <Link
            href="/app/progreso#racha"
            className="mb-1 inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[#0b0b0b] py-1.5 pr-3 pl-2 font-bold text-white tabular-nums dark:bg-white/10"
            aria-label={`Racha de ${f.streak} ${f.streak === 1 ? "semana" : "semanas"} seguidas`}
            title={`Racha: ${f.streak} ${f.streak === 1 ? "semana" : "semanas"} seguidas`}
          >
            <FireFlame size={18} heat={heatOf(f.streak)} still /> <span className="font-display text-[20px] leading-none italic">{f.streak}</span>
          </Link>
        ) : null}
      </div>
      {listo && closedId ? <SessionDone status={listo} scheduledId={closedId} name={athlete.first_name} progress={progress} /> : null}
      {/* Siempre montada: así, al marcar, festeja aunque ya no quede nada sin marcar. */}
      <WeekGap rows={unmarked} week={gapWeek} />
      {bienvenida ? (
        <Card className="border-accent/40 bg-accent-soft p-4 text-sm">
          <p className="font-semibold">¡Listo, ya estás registrado!</p>
          <p className="mt-1">Tu entrenador ya tiene tus datos. Cuando te asigne entrenamientos, los vas a ver acá. Tip: agregá esta página a la pantalla de inicio de tu celular.</p>
        </Card>
      ) : null}

      {todays.length ? (
        todays.map((t) => (
          <Link key={t.id} href={`/app/sesion/${t.id}`} className="block" data-testid="entrenamiento-hoy">
            <Card className="notch-lg relative overflow-hidden border-transparent hero-brand p-5 text-white transition-opacity hover:opacity-95">
              <span aria-hidden className="watermark -right-2 -bottom-3 text-[150px]">Hoy</span>
              <p className="kicker relative text-[#ff3b3f]">Hoy</p>
              <p className="relative mt-1.5 font-display text-[40px] leading-[0.95] font-extrabold italic uppercase">{t.workouts?.name}</p>
              <SessionStats w={t.workouts} />
              {t.status === "planned" ? (
                <span className={buttonVariants({ variant: "brand", className: "relative mt-5 h-[52px] w-full text-[17px]" })}>
                  <Play size={16} fill="currentColor" aria-hidden /> Empezar<span className="sr-only"> entrenamiento</span>
                </span>
              ) : (
                <span className="relative mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-white/12 text-[15px] font-semibold">
                  <Check size={18} aria-hidden /> {labelOf(SCHEDULE_STATUS, t.status)} · Ver la sesión
                </span>
              )}
            </Card>
          </Link>
        ))
      ) : next ? (
        <Link href={`/app/sesion/${next.id}`} className="block" data-testid="proximo-entrenamiento">
          <Card className="notch-lg relative overflow-hidden border-transparent hero-brand p-5 text-white transition-opacity hover:opacity-95">
            <span aria-hidden className="watermark -right-2 -bottom-3 text-[120px]">Libre</span>
            <p className="kicker relative text-[#ff3b3f]">Hoy descansás</p>
            <p className="relative mt-2 text-sm text-white/70 first-letter:uppercase">
              <span className="sr-only">Próximo entrenamiento: </span>
              <span className="font-semibold text-white">{longDate(next.date)}</span>
            </p>
            <p className="relative mt-1 font-display text-[32px] leading-[0.95] font-extrabold italic uppercase">{next.workouts?.name}</p>
            <SessionStats w={next.workouts} />
            <span className="relative mt-4 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-white/12 text-[15px] font-semibold">
              Ver la sesión <ChevronRight size={18} aria-hidden />
            </span>
          </Card>
        </Link>
      ) : (
        <Card className="p-5">
          <div className="flex items-start gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
              <Dumbbell size={22} />
            </div>
            <div>
              <p className="font-semibold">Todavía no tenés entrenamientos asignados</p>
              <p className="mt-1 text-sm text-muted-fg">Cuando {coach} te asigne uno, lo vas a ver acá.</p>
            </div>
          </div>
        </Card>
      )}

      {kit?.calendar_events ? (
        <TournamentCard
          comp={kit.calendar_events}
          tips={kit.tips}
          today={today}
          sessions={(kitSessions ?? []).map((s) => ({
            ...s,
            step: (s.date < kit.calendar_events!.start_date ? "previa" : s.date > kit.calendar_events!.end_date ? "recuperacion" : "torneo") as KitStep,
          }))}
        />
      ) : null}

      <div className={`grid gap-3 ${weekShown ? "grid-cols-1" : "grid-cols-2"}`}>
        {nextComp && daysToComp !== null ? (
          compInKit ? null : (
            <Link
              href={`/app/calendario?mes=${nextComp.start_date.slice(0, 7)}`}
              data-testid="proxima-competencia"
              aria-label={`Próxima competencia: ${nextComp.title}, ${daysToComp <= 0 ? "estás compitiendo" : `faltan ${daysToComp} ${daysToComp === 1 ? "día" : "días"}`}, ${longDate(nextComp.start_date)}${nextComp.location ? `, ${nextComp.location}` : ""}`}
              className="flex min-w-0 flex-col items-center rounded-lg border border-border bg-card p-3 text-center shadow-card transition hover:border-accent"
            >
              <Ring value={daysToComp <= 0 ? 100 : Math.max(6, 100 - (daysToComp / 60) * 100)} size={80} stroke={7}>
                {daysToComp <= 0 ? (
                  <Trophy size={30} className="text-accent" aria-hidden />
                ) : (
                  <>
                    <span className="block font-display text-[32px] font-extrabold text-accent italic tabular-nums">{daysToComp}</span>
                    <span className="block text-[10px] font-bold tracking-wider uppercase">{daysToComp === 1 ? "día" : "días"}</span>
                  </>
                )}
              </Ring>
              <Stars value={nextComp.importance} size={13} className="mt-1.5" />
              <span className="mt-1 flex w-full min-w-0 items-center justify-center gap-1 text-[13px] leading-tight font-semibold">
                <Trophy size={13} className="shrink-0 text-accent" aria-hidden />
                <span className="truncate">{nextComp.title}</span>
              </span>
            </Link>
          )
        ) : (
          <Link
            href="/app/calendario"
            data-testid="cargar-torneo"
            className="flex min-w-0 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-accent bg-accent-soft p-3 text-center transition hover:opacity-95"
          >
            <span className="relative grid h-14 w-14 place-items-center rounded-full bg-accent text-accent-fg">
              <Trophy size={26} aria-hidden />
              <span className="absolute -right-1 -bottom-1 grid h-6 w-6 place-items-center rounded-full border-2 border-card bg-[#0b0b0b] text-white">
                <Plus size={14} strokeWidth={3} aria-hidden />
              </span>
            </span>
            <span className="text-[15px] leading-tight font-bold">¿Cuándo es tu próximo torneo?</span>
          </Link>
        )}

        {weekShown ? null : (
        <Link
          href="/app/calendario"
          data-testid="progreso-semana"
          aria-label={`Tu semana: ${f.week.done} de ${f.week.total} ${f.week.total === 1 ? "entrenamiento" : "entrenamientos"}${f.week.state === "lit" ? ", semana cumplida" : f.week.left ? `, ${f.week.left === 1 ? "falta 1" : `faltan ${f.week.left}`}` : ""}`}
          className={`flex min-w-0 items-center rounded-lg border border-border bg-card p-3 shadow-card transition hover:border-accent ${compInKit ? "col-span-2 flex-row gap-4" : "flex-col"}`}
        >
          <Ring value={f.week.total ? (f.week.done / f.week.total) * 100 : 0} size={80} stroke={7} tone="stroke-success">
            <span className="font-display text-[30px] font-extrabold italic tabular-nums">
              {f.week.done}
              <span className="text-[18px] text-muted-fg">/{f.week.total}</span>
            </span>
          </Ring>
          <span className="sr-only">
            {f.week.done} de {f.week.total} {f.week.total === 1 ? "entrenamiento" : "entrenamientos"}
          </span>
          <span className={`flex w-full min-w-0 flex-col ${compInKit ? "items-start" : "items-center"}`}>
          <span className={`mt-1 text-[11px] leading-tight font-bold tracking-wide uppercase ${f.week.state === "lit" ? "text-success" : "text-muted-fg"}`}>
            {f.week.state === "lit" ? "¡Semana cumplida!" : f.week.left ? (f.week.left === 1 ? "Falta 1" : `Faltan ${f.week.left}`) : "Tu semana"}
          </span>
          <span className="mt-2 grid w-full grid-cols-7 gap-1 text-center">
            {week.map((d) => {
              const ev = weekEvents?.some((e) => e.start_date <= d.date && e.end_date >= d.date && e.kind === "torneo");
              return (
                <span key={d.v} title={`${d.label} ${d.day}${d.done ? " · hecho" : d.sessions.length && d.date < today ? (f.week.torneo ? " · semana de torneo, registrar es opcional" : " · no hecho") : d.sessions.length ? " · entrenamiento" : ""}`}>
                  <span className={`block text-[9px] font-bold ${d.today ? "text-accent" : "text-muted-fg"}`}>{d.label.slice(0, 1)}</span>
                  <span
                    className={`mt-0.5 block h-3.5 -skew-x-[12deg] rounded-[2px] ${
                      d.done ? "bg-success" : d.today && d.sessions.length ? "bg-[#0b0b0b] dark:bg-white" : d.sessions.length && d.date < today ? (f.week.torneo ? "bg-muted-fg/30" : "bg-accent") : d.sessions.length ? "bg-accent/30" : ev ? "bg-amber-400" : "bg-muted"
                    } ${d.today ? "outline-2 outline-offset-1 outline-accent" : ""}`}
                  />
                </span>
              );
            })}
          </span>
          </span>
        </Link>
        )}
      </div>

      {challengeItems.length ? <ChallengesFold items={challengeItems} monthLabel={monthLabel} daysLeft={daysLeft} /> : null}

      <div className={`grid gap-3 ${liftsDone ? "grid-cols-1" : "grid-cols-2"}`}>
        {!liftsDone ? (
          <Link
            href="/app/progreso#pesos"
            aria-label={`Control de ${monthLabel}: Cargá cuánto levantás en los básicos`}
            className="flex min-w-0 items-center gap-2.5 rounded-lg border border-border bg-card p-3 shadow-card transition hover:border-accent"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
              <Dumbbell size={19} aria-hidden />
            </span>
            <span className="text-[14px] leading-tight font-bold">Control de fuerza</span>
          </Link>
        ) : null}
        <Link
          href="/app/perfil#molestias"
          aria-label={`Avisar una molestia o dolor${injuries?.length ? ` (${injuries.length} ${injuries.length === 1 ? "registrada" : "registradas"})` : ""}`}
          className="flex min-w-0 items-center gap-2.5 rounded-lg border border-border bg-card p-3 shadow-card transition hover:border-accent"
        >
          <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-md bg-warn-soft text-warn">
            <TriangleAlert size={19} aria-hidden />
            {injuries?.length ? (
              <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-accent-fg">{injuries.length}</span>
            ) : null}
          </span>
          <span className="text-[14px] leading-tight font-bold">Molestia o dolor</span>
        </Link>
      </div>

      <Card className="todo-card overflow-hidden">
        <PushToggle row description="Te avisamos los días que tenés entrenamiento." />
      </Card>
    </div>
  );
}

/** Ejercicios, minutos e intensidad de una sesión como íconos con número. */
function SessionStats({ w }: { w: { est_duration_min: number | null; intensity_pct: number | null; workout_items: { id: string }[] } | null | undefined }) {
  if (!w) return null;
  const n = w.workout_items.length;
  return (
    <p className="relative mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
      <span className="inline-flex items-center gap-1.5" title="Ejercicios">
        <Dumbbell size={20} className="text-[#ff3b3f]" aria-hidden />
        <span className="font-display text-[28px] leading-none font-extrabold italic tabular-nums">{n}</span>
        <span className="sr-only">{n === 1 ? "ejercicio" : "ejercicios"}</span>
      </span>
      {w.est_duration_min ? (
        <span className="inline-flex items-center gap-1.5" title="Duración">
          <Clock size={20} className="text-[#ff3b3f]" aria-hidden />
          <span className="font-display text-[28px] leading-none font-extrabold italic tabular-nums">{w.est_duration_min}&apos;</span>
          <span className="sr-only">minutos</span>
        </span>
      ) : null}
      {w.intensity_pct ? (
        <span className="inline-flex items-center gap-1.5" title="Intensidad">
          <Gauge size={20} className="text-[#ff3b3f]" aria-hidden />
          <span className="sr-only">Intensidad</span>
          <span className="font-display text-[28px] leading-none font-extrabold italic tabular-nums">{w.intensity_pct}%</span>
        </span>
      ) : null}
    </p>
  );
}

const DONE_COPY: Record<string, { kicker: string; title: string; text: string; mark: string }> = {
  done: { kicker: "¡Listo! Quedó guardado", title: "¡Bien ahí", text: "Un entrenamiento más en la cuenta. Así se llega en forma a la competencia.", mark: "Hecho" },
  partial: { kicker: "¡Listo! Quedó guardado", title: "¡Algo es algo", text: "Hiciste una parte y eso también suma. La próxima vamos por todo.", mark: "Suma" },
  skipped: { kicker: "¡Listo! Quedó avisado", title: "Gracias por avisar", text: "Hay días que no se puede. Tu entrenador lo tiene en cuenta para la próxima.", mark: "Ok" },
};

const UNMARKED_DAYS = 7;

/** La semana de la sesión sin marcar: cada día con su estado, y cuántas lleva hechas. */
function weekOf(rows: { id: string; date: string; status: string }[], date: string, today: string): GapWeek {
  const monday = mondayOf(date);
  const days = DAYS.map((d, i) => {
    const day = addDays(monday, i);
    const ss = rows.filter((r) => r.date === day);
    const state: GapDay["state"] = !ss.length
      ? "none"
      : ss.some((r) => r.status === "done" || r.status === "partial")
        ? "done"
        : ss.every((r) => r.status === "skipped")
          ? "skipped"
          : day < today
            ? "missing"
            : "planned";
    return { label: d.label.slice(0, 2).toUpperCase(), date: day, state, ids: ss.map((r) => r.id) };
  });
  const inWeek = rows.filter((r) => mondayOf(r.date) === monday);
  return { days, done: inWeek.filter((r) => r.status === "done" || r.status === "partial").length, total: inWeek.length };
}

/** «Ayer · sáb 12» o «miércoles 9». */
function gapWhen(d: string, today: string) {
  if (d === addDays(today, -1)) {
    const short = new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)).replace(/[.,]/g, "");
    return `Ayer · ${short}`;
  }
  return longDate(d).split(" de ")[0].replace(",", "");
}

/** Mensaje al volver al inicio después de marcar el entrenamiento. */
async function SessionDone({ status, scheduledId, name, progress }: { status: string; scheduledId: string; name: string; progress: Progress }) {
  const copy = DONE_COPY[status] ?? DONE_COPY.done;
  const { supabase } = await requireAthlete();
  const { data: sw } = await supabase.from("scheduled_workouts").select("status, session_rpe, duration_min, comment, pain, workouts(name)").eq("id", scheduledId).maybeSingle();
  const title = status === "skipped" ? `${copy.title}, ${name}` : `${copy.title}, ${name}!`;
  return (
    <>
      <Card role="status" className="notch-lg hero-brand relative overflow-hidden border-transparent p-5 text-white">
        <ScrollTop />
        <span aria-hidden className="watermark -right-3 -bottom-4 text-[130px]">{copy.mark}</span>
        <div className="relative flex items-start justify-between gap-3">
          <p className="flex items-center gap-2 font-condensed text-[14px] font-bold tracking-[0.1em] text-white uppercase">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${status === "skipped" ? "bg-white/15" : "bg-emerald-500"}`}>
              <Check size={18} strokeWidth={3.5} aria-hidden />
            </span>
            {copy.kicker}
          </p>
          <Link href="/app" aria-label="Cerrar mensaje" className="-mt-1 -mr-1 grid h-8 w-8 place-items-center rounded-md text-white/60 hover:bg-white/10 hover:text-white">
            <X size={18} />
          </Link>
        </div>
        <p className="relative mt-2 font-display text-[36px] leading-[0.95] font-extrabold uppercase">{title}</p>
        <p className="relative mt-2 text-sm text-white/80">{copy.text}</p>
        {sw ? (
          <div className="relative mt-4 flex flex-wrap gap-2">
            {sw.workouts?.name ? <span className="rounded-[3px] bg-white/10 px-2 py-1 font-condensed text-[12px] font-bold tracking-wider uppercase">{sw.workouts.name}</span> : null}
            {sw.duration_min ? (
              <span className="inline-flex items-center gap-1 rounded-[3px] bg-white/10 px-2 py-1 font-condensed text-[12px] font-bold tracking-wider uppercase">
                <Clock size={13} aria-hidden /> {sw.duration_min} min
              </span>
            ) : null}
            {sw.session_rpe ? (
              <span className="inline-flex items-center gap-1 rounded-[3px] bg-[#ff3b3f] px-2 py-1 font-condensed text-[12px] font-bold tracking-wider uppercase">
                <Gauge size={13} aria-hidden /> Esfuerzo {sw.session_rpe}/10
              </span>
            ) : null}
          </div>
        ) : null}
        <FireNews progress={progress} />
        <p className="relative mt-4 text-xs text-white/60">¡Listo! Tu entrenador ya puede ver cómo te fue.</p>
        <Link href={`/app/sesion/${scheduledId}`} className="relative mt-2 inline-block font-condensed text-[13px] font-bold tracking-[0.08em] text-[#ff3b3f] uppercase">
          Ver el resumen →
        </Link>
      </Card>
      {sw && (sw.status === "done" || sw.status === "partial") ? (
        <SessionExtras scheduledId={scheduledId} rpe={sw.session_rpe} minutes={sw.duration_min} comment={sw.comment} pain={sw.pain} />
      ) : null}
    </>
  );
}

/** Modo torneo: la semana del torneo, con la previa, la activación, la recuperación y los consejos. */
function TournamentCard({
  comp,
  tips,
  today,
  sessions,
}: {
  comp: { title: string; start_date: string; end_date: string; location: string | null };
  tips: string[];
  today: string;
  sessions: { id: string; date: string; status: string; step: KitStep }[];
}) {
  const fmt = (d: string) =>
    new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)).replace(".", "");
  return (
    <section className="notch-lg hero-brand relative overflow-hidden rounded-2xl p-5 text-white" data-testid="modo-torneo-alumno">
      <span aria-hidden className="watermark -right-3 -bottom-4 text-[110px]">Torneo</span>
      <p className="kicker relative text-[#ff3b3f]">Modo torneo</p>
      <h2 className="relative mt-1 font-display text-[40px] leading-[0.9] font-extrabold uppercase">{kitHeadline(comp, today)}</h2>
      <p className="relative mt-1 text-sm text-white/75">
        {comp.title}
        {comp.location ? ` · ${comp.location}` : ""}
      </p>
      {sessions.length ? (
        <ol className="relative mt-4 grid grid-cols-1 gap-2">
          {sessions.map((s) => {
            const isToday = s.date === today;
            const done = s.status !== "planned";
            return (
              <li key={s.id}>
                <Link
                  href={`/app/sesion/${s.id}`}
                  className={`flex items-center gap-3 rounded-md px-3 py-2.5 transition ${isToday ? "bg-[#ff3b3f] text-white" : "bg-white/10 hover:bg-white/15"}`}
                >
                  <span className={`grid h-8 w-8 shrink-0 -skew-x-[8deg] place-items-center rounded-[4px] ${done ? "bg-white text-black" : isToday ? "bg-black/25" : "bg-white/10"}`}>
                    {done ? <Check size={16} className="skew-x-[8deg]" aria-hidden /> : <span className="skew-x-[8deg] font-display text-sm font-bold">{Number(s.date.slice(8))}</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-condensed text-[13px] font-bold tracking-[0.08em] uppercase">
                      {STEP_LABEL[s.step]}
                      {s.step === "torneo" ? " antes de jugar" : ""}
                    </span>
                    <span className={`block text-xs capitalize ${isToday ? "text-white/85" : "text-white/60"}`}>{isToday ? "Hoy" : fmt(s.date)}{done ? " · hecho" : ""}</span>
                  </span>
                  <ChevronRight size={16} className="text-white/60" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ol>
      ) : null}
      {tips.length ? (
        <div className="relative mt-4 rounded-md bg-white/[0.07] p-3">
          <p className="flex items-center gap-1.5 font-condensed text-[13px] font-bold tracking-[0.08em] text-[#ff3b3f] uppercase">
            <Lightbulb size={14} aria-hidden /> Consejos para el torneo
          </p>
          <ul className="mt-2 space-y-1.5 text-sm text-white/85">
            {tips.map((t, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 -skew-x-[12deg] bg-[#ff3b3f]" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** Dentro del mensaje de cierre: festeja la semana cumplida (la racha sube) y los logros que se desbloquearon recién. */
function FireNews({ progress }: { progress: Progress }) {
  const before = progress.before;
  if (!before) return null;
  const f = progress.fire;
  const weekNow = f.week.state === "lit" && before.fire.week.state !== "lit";
  const fresh = newlyUnlocked(before.badges, progress.badges);
  if (!weekNow && !fresh.length) return null;
  return (
    <div className="relative mt-4 space-y-2">
      {weekNow ? (
        <div className="flex items-center gap-3 rounded-md bg-white/10 p-3">
          <FireFlame size={40} heat={Math.max(1, heatOf(f.streak))} />
          <div>
            <p className="font-condensed text-[15px] leading-tight font-bold tracking-wide uppercase">¡Semana cumplida!</p>
            <p className="text-sm text-white/80">
              {f.streak > 1 ? `Tu racha sube a ${f.streak} semanas seguidas.` : "Prendiste el fuego: primera semana de tu racha."}
              {f.level.key !== before.fire.level.key ? ` Nuevo nivel: ${f.level.label}.` : ""}
            </p>
          </div>
        </div>
      ) : null}
      {fresh.map((b) => (
        <div key={b.key} className="flex items-center gap-3 rounded-md border border-[#ff3b3f]/50 p-3">
          <span className="grid h-9 w-9 shrink-0 -skew-x-[8deg] place-items-center rounded-[4px] bg-[#ff3b3f]">
            <span className="skew-x-[8deg] font-display text-lg font-extrabold">★</span>
          </span>
          <div>
            <p className="font-condensed text-[13px] font-bold tracking-[0.12em] text-[#ff3b3f] uppercase">Nuevo logro</p>
            <p className="text-sm leading-tight font-semibold">{b.label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
