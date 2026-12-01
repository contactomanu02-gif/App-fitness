import Link from "next/link";
import { Check, ChevronRight, Dumbbell, Lightbulb, Plus, TriangleAlert, Trophy, X } from "lucide-react";
import { requireAthlete } from "@/lib/session";
import { Badge, Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { DAYS, labelOf } from "@/lib/athletes";
import { addDays, longDate, mondayOf, todayISO } from "@/lib/dates";
import { EVENT_KINDS, SCHEDULE_STATUS } from "@/lib/calendar";
import { monthStart } from "@/lib/progress";
import { ensureMonthChallenges, monthChallenges } from "@/lib/progress-data";
import { loadProgress } from "@/components/progress/progress-view";
import { Flame as FireFlame, heatOf } from "@/components/progress/fire";
import { newlyUnlocked, weekMessage } from "@/lib/streak";
import type { Progress } from "@/components/progress/progress-view";
import { ChallengesFold } from "@/components/progress/challenges-fold";
import { challengeProgress } from "@/lib/shared/challenges";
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
  const [progress, challenges, { data: injuries }, { data: upcoming }, { data: weekEvents }, { data: nextComp }, { data: kits }] = await Promise.all([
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
  ]);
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
  const won = challenges.filter((c) => challengeProgress(c.steps, c.done).finished).length;
  const tagline =
    won === challenges.length ? "¡Los completaste todos! Sos una máquina." : won === 0 ? (daysLeft <= 7 ? "Quedan pocos días, pero todavía llegás." : "Nuevo mes, nuevos desafíos.") : won >= challenges.length / 2 ? "Vas volando. ¡No aflojes!" : "Buen arranque. Vamos por el próximo.";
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
            className="mb-1 inline-flex shrink-0 items-center gap-1.5 rounded-[4px] bg-[#0b0b0b] py-1.5 pr-3 pl-2 font-condensed text-[13px] font-bold tracking-wider text-white uppercase tabular-nums dark:bg-white/10"
            aria-label={`Racha de ${f.streak} ${f.streak === 1 ? "semana" : "semanas"} seguidas`}
          >
            <FireFlame size={17} heat={heatOf(f.streak)} still /> {f.streak} {f.streak === 1 ? "semana" : "semanas"}
          </Link>
        ) : null}
      </div>
      {listo && closedId ? <SessionDone status={listo} scheduledId={closedId} name={athlete.first_name} progress={progress} /> : null}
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
              <p className="kicker relative text-[#ff3b3f]">Entrenamiento de hoy</p>
              <p className="relative mt-1.5 font-display text-[38px] leading-[0.95] font-extrabold italic uppercase">{t.workouts?.name}</p>
              <p className="relative mt-1.5 text-sm text-white/70">
                {t.workouts?.workout_items.length} {t.workouts?.workout_items.length === 1 ? "ejercicio" : "ejercicios"}
                {t.workouts?.est_duration_min ? ` · ${t.workouts.est_duration_min} min` : ""}
                {t.workouts?.intensity_pct ? ` · Intensidad ${t.workouts.intensity_pct}%` : ""}
              </p>
              {t.status === "planned" ? (
                <span className={buttonVariants({ variant: "brand", className: "relative mt-5 h-[52px] w-full text-[17px]" })}>
                  Empezar entrenamiento <ChevronRight size={18} aria-hidden />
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
            <p className="relative mt-2 text-sm text-white/70">
              Próximo entrenamiento · <span className="font-semibold text-white">{longDate(next.date)}</span>
            </p>
            <p className="relative mt-1 font-display text-[32px] leading-[0.95] font-extrabold italic uppercase">{next.workouts?.name}</p>
            <p className="relative mt-1 text-sm text-white/70">
              {next.workouts?.workout_items.length} {next.workouts?.workout_items.length === 1 ? "ejercicio" : "ejercicios"}
              {next.workouts?.est_duration_min ? ` · ${next.workouts.est_duration_min} min` : ""}
              {next.workouts?.intensity_pct ? ` · Intensidad ${next.workouts.intensity_pct}%` : ""}
            </p>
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

      {nextComp && daysToComp !== null ? (
        compInKit ? null : (
          <Link href={`/app/calendario?mes=${nextComp.start_date.slice(0, 7)}`} className="block">
            <Card className="flex items-center gap-4 p-4 transition hover:border-accent">
              <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-accent text-accent-fg">
                {daysToComp <= 0 ? (
                  <Trophy size={28} />
                ) : (
                  <span className="text-center leading-none">
                    <span className="block font-display text-3xl font-bold">{daysToComp}</span>
                    <span className="text-[10px] font-semibold uppercase">{daysToComp === 1 ? "día" : "días"}</span>
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="kicker text-accent">{daysToComp <= 0 ? "Estás compitiendo" : "Próxima competencia"}</p>
                <p className="truncate font-semibold">{nextComp.title}</p>
                <Stars value={nextComp.importance} size={15} className="my-0.5" />
                <p className="text-sm text-muted-fg">
                  {longDate(nextComp.start_date)}
                  {nextComp.location ? ` · ${nextComp.location}` : ""}
                </p>
              </div>
              <ChevronRight size={18} className="shrink-0 text-muted-fg" aria-hidden />
            </Card>
          </Link>
        )
      ) : (
        <Link href="/app/calendario" className="block" data-testid="cargar-torneo">
          <Card className="border-2 border-dashed border-accent bg-accent-soft p-5 transition hover:opacity-95">
            <div className="flex items-center gap-4">
              <div className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-2xl bg-accent text-accent-fg">
                <Trophy size={24} aria-hidden />
              </div>
              <div className="min-w-0">
                <p className="kicker text-accent">Tus torneos</p>
                <p className="mt-0.5 text-[17px] leading-tight font-bold">¿Cuándo es tu próximo torneo?</p>
              </div>
            </div>
            <p className="mt-3 text-sm text-muted-fg">Cargalo y tu entrenador arma la planificación para que llegues en tu mejor forma.</p>
            <span className={buttonVariants({ variant: "brand", className: "mt-3 w-full" })}>
              <Plus size={18} aria-hidden /> Cargar torneo
            </span>
          </Card>
        </Link>
      )}

      <Card className="p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="section-title">Tu semana</h2>
          <Link href="/app/calendario" className="text-sm font-semibold text-accent">Calendario</Link>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5 px-1 text-center">
          {week.map((d) => (
            <div
              key={d.v}
              className={`relative -skew-x-[8deg] rounded-md py-2 ${d.today ? "bg-[#0b0b0b] text-white shadow-[inset_0_-3px_0_var(--accent)] dark:bg-white dark:text-black" : d.done ? "bg-success-soft text-success" : d.sessions.length ? "bg-accent-soft text-accent" : "bg-muted"}`}
              aria-label={`${d.label} ${d.day}${d.sessions.length ? `, ${d.sessions.map((x) => x.workouts?.name).join(", ")}${d.done ? ", hecho" : ""}` : ""}`}
            >
              <div className="skew-x-[8deg]">
              <p className={`text-[10px] font-semibold tracking-wider uppercase ${d.today || d.sessions.length ? "opacity-80" : "text-muted-fg"}`}>{d.label}</p>
              <p className="font-display text-xl leading-tight font-bold">{d.day}</p>
              <span className={`mx-auto mt-1 block h-1.5 w-1.5 rounded-full ${d.done ? "bg-success" : d.sessions.length ? "bg-accent" : "bg-transparent"}`} />
              </div>
            </div>
          ))}
        </div>
        {weekEvents?.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {weekEvents.map((e) => (
              <Badge key={e.id} tone={e.kind === "torneo" ? "warn" : "neutral"}>
                {labelOf(EVENT_KINDS, e.kind)}: {e.title}
                {e.kind === "torneo" ? <Stars value={e.importance} size={11} className="ml-1" /> : null}
              </Badge>
            ))}
          </div>
        ) : null}
        {f.week.total ? (
          <div className="mt-4" data-testid="progreso-semana">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm">
                <span className="font-display text-lg font-bold tabular-nums">{f.week.done} de {f.week.total}</span> {f.week.total === 1 ? "entrenamiento" : "entrenamientos"}
              </p>
              <p className="text-[13px] text-muted-fg">{f.week.state === "lit" ? "Semana cumplida" : f.week.left ? (f.week.left === 1 ? "Falta 1" : `Faltan ${f.week.left}`) : ""}</p>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={f.week.done} aria-valuemin={0} aria-valuemax={f.week.total} aria-label={`${f.week.done} de ${f.week.total} entrenamientos de la semana`}>
              <div className={`h-full rounded-full transition-all ${f.week.state === "lit" ? "bg-success" : "bg-accent"}`} style={{ width: `${Math.round((f.week.done / f.week.total) * 100)}%` }} />
            </div>
          </div>
        ) : null}
        <Link href="/app/progreso#racha" data-testid="racha-semana" className="mt-3 flex items-center gap-2 text-[13px] leading-snug text-muted-fg">
          <FireFlame size={18} heat={heatOf(f.streak)} still />
          <span>
            {f.week.state === "open" && !f.week.torneo
              ? f.streak
                ? `Completá la semana y tu racha sube a ${f.ifCompleted} semanas.`
                : "Completá la semana y prendé el fuego de tu racha."
              : weekMessage(f)}
          </span>
        </Link>
      </Card>

      {challengeItems.length ? <ChallengesFold items={challengeItems} monthLabel={monthLabel} daysLeft={daysLeft} tagline={tagline} /> : null}

      <Card className="todo-card overflow-hidden">
        <p className="kicker px-4 pt-3.5 text-muted-fg">Para hacer</p>
        {!liftsDone ? (
          <Link href="/app/progreso#pesos" className="todo-item flex items-center gap-3 px-4 py-3.5 transition hover:bg-muted/50">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
              <Dumbbell size={19} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-tight">Control de {monthLabel}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-muted-fg">Cargá cuánto levantás en los básicos · 1 minuto</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-muted-fg" aria-hidden />
          </Link>
        ) : null}
        <PushToggle row description="Te avisamos los días que tenés entrenamiento." />
      </Card>

      <Link href="/app/perfil#molestias" className="flex items-center justify-center gap-2 py-1 text-sm text-muted-fg">
        <TriangleAlert size={16} aria-hidden />
        <span className="underline underline-offset-2">Avisar una molestia o dolor</span>
        {injuries?.length ? <Badge tone="warn">{injuries.length === 1 ? "1 registrada" : `${injuries.length} registradas`}</Badge> : null}
      </Link>
    </div>
  );
}

const DONE_COPY: Record<string, { kicker: string; title: string; text: string; mark: string }> = {
  done: { kicker: "Entrenamiento completo", title: "¡Bien ahí", text: "Un entrenamiento más en la cuenta. Así se llega en forma a la competencia.", mark: "Hecho" },
  partial: { kicker: "Entrenamiento registrado", title: "¡Algo es algo", text: "Hiciste una parte y eso también suma. La próxima vamos por todo.", mark: "Suma" },
  skipped: { kicker: "Quedó avisado", title: "Gracias por avisar", text: "Hay días que no se puede. Tu entrenador lo tiene en cuenta para la próxima.", mark: "Ok" },
};

/** Mensaje al volver al inicio después de marcar el entrenamiento. */
async function SessionDone({ status, scheduledId, name, progress }: { status: string; scheduledId: string; name: string; progress: Progress }) {
  const copy = DONE_COPY[status] ?? DONE_COPY.done;
  const { supabase } = await requireAthlete();
  const { data: sw } = await supabase.from("scheduled_workouts").select("session_rpe, duration_min, workouts(name)").eq("id", scheduledId).maybeSingle();
  const title = status === "skipped" ? `${copy.title}, ${name}` : `${copy.title}, ${name}!`;
  return (
    <Card role="status" className="notch-lg hero-brand relative overflow-hidden border-transparent p-5 text-white">
      <span aria-hidden className="watermark -right-3 -bottom-4 text-[130px]">{copy.mark}</span>
      <div className="relative flex items-start justify-between gap-3">
        <p className="kicker text-[#ff3b3f]">{copy.kicker}</p>
        <Link href="/app" aria-label="Cerrar mensaje" className="-mt-1 -mr-1 grid h-8 w-8 place-items-center rounded-md text-white/60 hover:bg-white/10 hover:text-white">
          <X size={18} />
        </Link>
      </div>
      <p className="relative mt-2 font-display text-[36px] leading-[0.95] font-extrabold uppercase">{title}</p>
      <p className="relative mt-2 text-sm text-white/80">{copy.text}</p>
      {sw ? (
        <div className="relative mt-4 flex flex-wrap gap-2">
          {sw.workouts?.name ? <span className="rounded-[3px] bg-white/10 px-2 py-1 font-condensed text-[12px] font-bold tracking-wider uppercase">{sw.workouts.name}</span> : null}
          {sw.duration_min ? <span className="rounded-[3px] bg-white/10 px-2 py-1 font-condensed text-[12px] font-bold tracking-wider uppercase">{sw.duration_min} min</span> : null}
          {sw.session_rpe ? <span className="rounded-[3px] bg-[#ff3b3f] px-2 py-1 font-condensed text-[12px] font-bold tracking-wider uppercase">Esfuerzo {sw.session_rpe}/10</span> : null}
        </div>
      ) : null}
      <FireNews progress={progress} />
      <p className="relative mt-4 text-xs text-white/60">¡Listo! Tu entrenador ya puede ver cómo te fue.</p>
      <Link href={`/app/sesion/${scheduledId}`} className="relative mt-2 inline-block font-condensed text-[13px] font-bold tracking-[0.08em] text-[#ff3b3f] uppercase">
        Ver el resumen →
      </Link>
    </Card>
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
