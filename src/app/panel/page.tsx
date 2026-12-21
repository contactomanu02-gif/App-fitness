import Link from "@/components/link";
import { Stars } from "@/components/stars";
import { Bandage, ChevronDown, ChevronRight, ClipboardList, Trophy, Users } from "lucide-react";
import { Ring } from "@/components/ui/ring";
import { requireStaff } from "@/lib/session";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { SEVERITIES, labelOf } from "@/lib/athletes";
import { cn, formatDate, fullName, initials } from "@/lib/utils";
import { addDays, mondayOf, shortDate, todayISO, tzOf } from "@/lib/dates";
import { adherence, lowAdherence, tournamentWeeksBy } from "@/lib/adherence";
import { isOptional } from "@/lib/streak";
import { AlertsList } from "@/components/alerts-list";
import { PushToggle } from "@/components/push-toggle";
import { Flame, heatOf } from "@/components/progress/fire";
import { orgStreaks } from "@/lib/streak-data";

export const metadata = { title: "Inicio" };

function Stat({ label, value, href, icon, warn }: { label: string; value: number | string; href?: string; icon: React.ReactNode; warn?: boolean }) {
  const body = (
    <div className={cn("flex h-full flex-col items-center rounded-2xl border px-1 py-3 text-center shadow-card transition hover:brightness-95", warn ? "border-accent/30 bg-accent-soft" : "border-border bg-card")}>
      {icon}
      <p className={cn("mt-1 font-display text-[26px] leading-none font-extrabold tabular-nums", warn && "text-accent")}>{value}</p>
      <p className="mt-1 text-[10px] leading-tight text-muted-fg">{label}</p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

const DAY_LETTERS = ["L", "M", "M", "J", "V", "S", "D"];

export default async function Page() {
  const { supabase, org, profile } = await requireStaff();
  const today = todayISO();
  const from14 = addDays(today, -13);
  const monday = mondayOf(today);
  const [{ data: athletes }, { data: injuries }, { data: alerts }, { data: recent }, { data: comps }, streaks, { data: weekRows }, { data: groups }, { data: recentComps }] = await Promise.all([
    supabase.from("athletes").select("id, first_name, last_name, user_id, email, timezone, invitations(accepted_at, revoked_at, expires_at)").eq("org_id", org.id).eq("status", "active"),
    supabase
      .from("injuries")
      .select("id, body_area, severity, status, started_on, created_by, created_at, athletes!inner(id, first_name, last_name, user_id, status)")
      .eq("org_id", org.id)
      .neq("status", "resuelta")
      .eq("athletes.status", "active")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("alerts").select("id, kind, message, athlete_id, created_at, scheduled_workouts(date)").eq("org_id", org.id).is("read_at", null).order("created_at", { ascending: false }).limit(100),
    supabase
      .from("scheduled_workouts")
      .select("id, athlete_id, workout_id, date, status, workouts(name), athletes!inner(first_name, last_name, status)")
      .eq("org_id", org.id)
      .eq("athletes.status", "active")
      .gte("date", from14)
      .lte("date", today)
      .order("date", { ascending: false }),
    supabase
      .from("calendar_events")
      .select("id, title, start_date, location, importance, athlete_id, athletes!inner(first_name, last_name, status)")
      .eq("org_id", org.id)
      .eq("kind", "torneo")
      .eq("athletes.status", "active")
      .gte("end_date", today)
      .lte("start_date", addDays(today, 90))
      .order("start_date")
      .limit(12),
    orgStreaks(supabase, org.id, today),
    supabase.from("scheduled_workouts").select("athlete_id, date, status").eq("org_id", org.id).gte("date", monday).lte("date", addDays(monday, 6)),
    supabase.from("athlete_groups").select("id, name, group_members(athlete_id)").eq("org_id", org.id),
    // Torneos de estas semanas: ahí registrar es opcional (no cuenta como falta ni se pinta en rojo).
    supabase
      .from("calendar_events")
      .select("athlete_id, start_date, end_date")
      .eq("org_id", org.id)
      .eq("kind", "torneo")
      .gte("end_date", mondayOf(from14))
      .lte("start_date", addDays(monday, 6))
      .limit(1000),
  ]);
  const torneosBy = tournamentWeeksBy(recentComps ?? []);
  const optional = (r: { athlete_id: string; date: string; status: string }) => isOptional(r, torneosBy.get(r.athlete_id));
  const soon = (comps ?? []).filter((c) => c.start_date <= addDays(today, 14));
  const { data: kits } = soon.length
    ? await supabase.from("competition_kits").select("event_id").in("event_id", soon.map((c) => c.id))
    : { data: [] };
  const withKit = new Set((kits ?? []).map((k) => k.event_id));
  // «Hoy» de cada alumno en su hora (alguno puede vivir en otro país): lo de hoy todavía no es falta.
  const todayOf = new Map((athletes ?? []).map((a) => [a.id, todayISO(undefined, tzOf(a))]));
  const todayFor = (id: string) => todayOf.get(id) ?? today;
  const rows = recent ?? [];
  const counted = rows.filter((r) => !optional(r));
  // Cumplimiento semanal: solo el grupo «Online» (si existe); si no hay ese grupo, todos los alumnos.
  const isOnline = (n: string) => n.trim().toLowerCase() === "online";
  const onlineGroup = (groups ?? []).find((g) => isOnline(g.name));
  const onlineIds = onlineGroup ? new Set(onlineGroup.group_members.map((m) => m.athlete_id)) : null;
  const week = adherence(
    onlineIds ? counted.filter((r) => onlineIds.has(r.athlete_id)) : counted,
    mondayOf(today),
    addDays(mondayOf(today), 6),
    today,
  );
  const pending = counted.filter((r) => r.status === "planned" && r.date < todayFor(r.athlete_id) && r.date >= addDays(today, -7));
  const low = lowAdherence(rows, from14, today, 60, 2, torneosBy);

  const list = athletes ?? [];
  const withAccount = list.filter((a) => a.user_id).length;
  const invited = list.filter(
    (a) => !a.user_id && a.invitations.some((i) => !i.accepted_at && !i.revoked_at && new Date(i.expires_at) > new Date()),
  ).length;
  const notInvited = list.length - withAccount - invited;
  // Semáforo: la semana de cada alumno en cuadritos; los que andan mal, arriba.
  const lowIds = new Set(low.map((l) => l.athleteId));
  const board = list
    .map((a) => {
      const mine = (weekRows ?? []).filter((r) => r.athlete_id === a.id);
      const t = todayFor(a.id);
      const days = DAY_LETTERS.map((_, i) => {
        const date = addDays(monday, i);
        const day = mine.filter((r) => r.date === date);
        if (!day.length) return { date, st: "none" as const };
        if (day.every((r) => r.status === "done")) return { date, st: "done" as const };
        if (day.some((r) => r.status === "done" || r.status === "partial")) return { date, st: "partial" as const };
        if (day.every((r) => optional(r))) return { date, st: date < t || day.some((r) => r.status === "skipped") ? ("torneo" as const) : ("next" as const) };
        if (day.some((r) => r.status === "skipped") || date < t) return { date, st: "miss" as const };
        return { date, st: "next" as const };
      });
      const missed = days.filter((d) => d.st === "miss").length;
      const level = missed >= 2 || (lowIds.has(a.id) && missed) ? 2 : missed || lowIds.has(a.id) ? 1 : 0;
      const done = days.filter((d) => d.st === "done" || d.st === "partial").length;
      return { a, days, level, missed, done, due: mine.filter((r) => !optional(r) || r.date >= t).length };
    })
    .sort((x, y) => y.level - x.level || y.missed - x.missed || fullName(x.a).localeCompare(fullName(y.a), "es"));
  // Semáforo por grupo (desplegables): «Online» primero y abierto; los que no tienen grupo, al final.
  const boardGroups = (groups ?? [])
    .map((g) => {
      const ids = new Set(g.group_members.map((m) => m.athlete_id));
      return { key: g.id, name: g.name, rows: board.filter((b) => ids.has(b.a.id)) };
    })
    .filter((g) => g.rows.length)
    .sort((x, y) => Number(isOnline(y.name)) - Number(isOnline(x.name)) || x.name.localeCompare(y.name, "es"));
  const grouped = new Set((groups ?? []).flatMap((g) => g.group_members.map((m) => m.athlete_id)));
  const loose = board.filter((b) => !grouped.has(b.a.id));
  if (boardGroups.length && loose.length) boardGroups.push({ key: "sin-grupo", name: "Sin grupo", rows: loose });
  const first = profile?.full_name?.split(" ")[0];
  const hour = Number(new Intl.DateTimeFormat("es-AR", { hour: "numeric", hour12: false, timeZone: "America/Argentina/Buenos_Aires" }).format(new Date()));
  const greeting = hour < 13 ? "Buen día" : hour < 20 ? "Buenas tardes" : "Buenas noches";

  return (
    <div>
      <div>
        <p className="kicker text-muted-fg">Panel del entrenador</p>
        <h1 className="mt-1 text-4xl">{greeting}{first ? `, ${first}` : ""}</h1>
      </div>

      <div className="mt-6 max-w-xl empty:hidden">
        <PushToggle compact description="Activalos y te avisamos en el celular cuando un alumno se registra, termina o no hace una sesión, reporta una molestia, cambia un ejercicio o carga sus pesos." />
      </div>

      {!list.length ? (
        <Card className="mt-6">
          <EmptyState
            title="Empezá cargando a tus alumnos"
            text="Creá la ficha de cada uno con sus datos y objetivos, y mandales la invitación para que entren desde el celular."
            action={<Link href="/panel/alumnos/nuevo" className={buttonVariants()}>Cargar alumno</Link>}
          />
        </Card>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-4 gap-2" data-testid="numeros-panel">
            <Stat label="Alumnos activos" value={list.length} href="/panel/alumnos" icon={<Users size={20} className="text-info" aria-hidden />} />
            <Stat
              label={onlineGroup ? `Cumplimiento semanal · ${onlineGroup.name.trim()}` : "Cumplimiento semanal"}
              value={week.pct === null ? "—" : `${week.pct}%`}
              icon={<Ring value={week.pct ?? 0} size={26} stroke={4} tone="stroke-emerald-500" />}
            />
            <Stat label="Sin registrar (7 días)" value={pending.length} icon={<ClipboardList size={20} className="text-warn" aria-hidden />} />
            <Stat label="Lesiones activas" value={injuries?.length ?? 0} warn={Boolean(injuries?.length)} icon={<Bandage size={20} className={injuries?.length ? "text-accent" : "text-muted-fg"} aria-hidden />} />
          </div>

          <Card className="mt-4 p-4" data-testid="semaforo">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="kicker text-accent">Esta semana</h2>
              <ul className="flex gap-2.5 text-[11px] text-muted-fg" aria-label="Colores">
                {[
                  ["bg-emerald-600", "hizo"],
                  ["bg-amber-400", "parte"],
                  ["bg-accent", "faltó"],
                  ["bg-ink", "le toca"],
                ].map(([c, l]) => (
                  <li key={l} className="flex items-center gap-1">
                    <span className={cn("h-2.5 w-2.5 rounded-[2px]", c)} aria-hidden />
                    {l}
                  </li>
                ))}
                {board.some((b) => b.days.some((d) => d.st === "torneo")) ? (
                  <li className="flex items-center gap-1">
                    <Trophy size={11} className="text-amber-500" aria-hidden />
                    torneo (opcional)
                  </li>
                ) : null}
              </ul>
            </div>
            {boardGroups.length ? (
              <div className="mt-3 space-y-2">
                {boardGroups.map((g, i) => {
                  const red = g.rows.filter((r) => r.level === 2).length;
                  return (
                    <details key={g.key} className="group/sg rounded-xl border border-border" open={isOnline(g.name) || (i === 0 && !boardGroups.some((x) => isOnline(x.name)))} data-testid="semaforo-grupo">
                      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0 flex-1 truncate font-display text-[17px] leading-none font-extrabold uppercase">{g.name}</span>
                        <span className="text-xs text-muted-fg">{g.rows.length}</span>
                        {red ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-xs font-bold text-accent">
                            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden /> {red}
                            <span className="sr-only"> con atención</span>
                          </span>
                        ) : null}
                        <ChevronDown size={18} className="shrink-0 text-muted-fg transition-transform group-open/sg:rotate-180" aria-hidden />
                      </summary>
                      <div className="border-t border-border px-3">
                        <BoardList rows={g.rows} today={today} className="" />
                      </div>
                    </details>
                  );
                })}
              </div>
            ) : (
              <BoardList rows={board} today={today} />
            )}
          </Card>

          {pending.length ? (
            <details className="group/sr mt-4 overflow-hidden rounded-2xl border border-border bg-card shadow-card" data-testid="sin-registrar">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-warn-soft text-warn">
                  <ClipboardList size={18} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Sin registrar</span>
                  <span className="block text-sm text-muted-fg">Últimos 7 días</span>
                </span>
                <span className="rounded-full bg-warn-soft px-2.5 py-0.5 text-sm font-bold text-warn tabular-nums">{pending.length}</span>
                <ChevronDown size={18} className="shrink-0 text-muted-fg transition-transform group-open/sr:rotate-180" aria-hidden />
              </summary>
              <ul className="divide-y divide-border border-t border-border">
                {pending.slice(0, 8).map((r) => (
                  <li key={r.id}>
                    <Link href={`/panel/rutinas/sesion/${r.workout_id}`} className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-muted/60">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{fullName(r.athletes)}</p>
                        <p className="truncate text-sm text-muted-fg">{r.workouts?.name}</p>
                      </div>
                      <span className="shrink-0 text-sm text-muted-fg">{shortDate(r.date)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          <Link href="/panel/desafios" className="mt-4 block">
            <Card className="flex items-center gap-3 p-3 transition hover:border-accent">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"><Trophy size={18} aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Desafíos del mes</span>
              </span>
              <ChevronRight size={18} className="text-muted-fg" aria-hidden />
            </Card>
          </Link>

          <Card className="mt-4">
            <CardHeader title="Calendario competitivo" subtitle="Próximos 90 días" />
            {comps?.length ? (
              <ul className="divide-y divide-border px-5 pb-3">
                {comps.map((c) => {
                  const days = Math.round((new Date(`${c.start_date}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 864e5);
                  return (
                    <li key={c.id}>
                      <Link href={`/panel/alumnos/${c.athlete_id}/competencias${days <= 14 ? "#modo-torneo" : ""}`} className="flex items-center gap-3 py-2.5 hover:opacity-80">
                        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-center leading-none ${days <= 14 ? "bg-accent text-accent-fg" : "bg-muted"}`}>
                          <span>
                            <b className="block text-base">{Math.max(0, days)}</b>
                            <span className="text-[9px] uppercase">días</span>
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate font-medium">{c.title}</span>
                            <Stars value={c.importance} size={13} />
                          </span>
                          <span className="block truncate text-sm text-muted-fg">
                            {fullName(c.athletes)} · {shortDate(c.start_date)}
                            {c.location ? ` · ${c.location}` : ""}
                          </span>
                          {days <= 14 ? (
                            withKit.has(c.id) ? (
                              <Badge tone="success" className="mt-1">Modo torneo aprobado</Badge>
                            ) : (
                              <Badge tone="accent" className="mt-1">Modo torneo: falta aprobar</Badge>
                            )
                          ) : null}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="px-5 pb-4 text-sm text-muted-fg">Ningún alumno cargó competencias todavía. Ellos las cargan al registrarse o desde su calendario, y vos desde la agenda de cada alumno.</p>
            )}
          </Card>

          {alerts?.length ? (
            <Card className="mt-4">
              <CardHeader title="Avisos" subtitle="Dolor, sesiones no realizadas y esfuerzos muy altos" />
              <AlertsList alerts={alerts.map((a) => ({ ...a, when: a.scheduled_workouts ? `sesión del ${shortDate(a.scheduled_workouts.date)}` : formatDate(a.created_at) }))} />
            </Card>
          ) : null}

          <FireBoard list={list} streaks={streaks} />

          {notInvited + invited > 0 ? (
            <Card className="mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="text-sm">
                {notInvited > 0 ? `${notInvited === 1 ? "1 alumno todavía no recibió" : `${notInvited} alumnos todavía no recibieron`} la invitación. ` : ""}
                {invited > 0 ? `${invited === 1 ? "1 invitación pendiente" : `${invited} invitaciones pendientes`} de aceptar.` : ""}
              </p>
              <Link href="/panel/alumnos" className={buttonVariants({ variant: "outline", size: "sm" })}>Ver alumnos</Link>
            </Card>
          ) : null}

          <Card className="mt-4">
            <CardHeader title="Lesiones y molestias activas" subtitle="Las que reportan tus alumnos aparecen marcadas." />
            {injuries?.length ? (
              <ul className="divide-y divide-border border-t border-border">
                {injuries.map((i) => {
                  const byAthlete = Boolean(i.athletes.user_id && i.created_by === i.athletes.user_id);
                  return (
                    <li key={i.id}>
                      <Link href={`/panel/alumnos/${i.athletes.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-muted/60">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{fullName(i.athletes)}</p>
                          <p className="truncate text-sm text-muted-fg">
                            {i.body_area}
                            {i.started_on ? ` · desde el ${formatDate(i.started_on)}` : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <Badge tone={i.severity === "grave" ? "danger" : "warn"}>{labelOf(SEVERITIES, i.severity)}</Badge>
                          {byAthlete ? <Badge tone="accent">Reportada por el alumno</Badge> : null}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-sm text-muted-fg">No hay lesiones activas.</p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

/** Rachas de fuego de los alumnos: quién viene encendido y a quién le falta poco esta semana. */
function FireBoard({ list, streaks }: { list: { id: string; first_name: string; last_name: string | null }[]; streaks: Awaited<ReturnType<typeof orgStreaks>> }) {
  const ranked = list
    .map((a) => ({ a, f: streaks.get(a.id) }))
    .filter((x): x is { a: (typeof list)[number]; f: NonNullable<typeof x.f> } => !!x.f && (x.f.streak > 0 || x.f.week.state === "open"))
    .sort((x, y) => y.f.streak - x.f.streak || y.f.week.done - x.f.week.done);
  const lit = ranked.filter((x) => x.f.streak > 0).length;
  return (
    <Card className="mt-4">
      <CardHeader title="Rachas de fuego" subtitle={lit ? `${lit} de ${list.length} con la racha encendida` : "Semanas seguidas con todas las sesiones hechas"} />
      {ranked.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {ranked.slice(0, 8).map(({ a, f }) => (
            <li key={a.id}>
              <Link href={`/panel/alumnos/${a.id}/progreso#racha`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/60">
                <Flame size={24} heat={heatOf(f.streak)} still={!f.streak} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{fullName(a)}</span>
                  <span className="block truncate text-sm text-muted-fg">
                    {f.week.state === "lit" ? "Semana cumplida" : f.week.state === "open" ? `${f.week.torneo ? "Semana de torneo · " : "Esta semana "}${f.week.done} de ${f.week.total}` : f.week.state === "torneo" ? "Semana de torneo: la racha no se corta" : f.week.state === "out" ? "Esta semana con falta" : "Sin sesiones esta semana"}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-display text-2xl leading-none font-bold tabular-nums">{f.streak}</span>
                  <span className="text-[11px] text-muted-fg">{f.streak === 1 ? "semana" : "semanas"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-5 text-sm text-muted-fg">Todavía nadie tiene racha. Cada semana con todas las sesiones hechas prende el fuego.</p>
      )}
    </Card>
  );
}

type BoardRow = {
  a: { id: string; first_name: string; last_name: string };
  days: { date: string; st: "done" | "partial" | "miss" | "next" | "none" | "torneo" }[];
  level: number;
  done: number;
  due: number;
};

/** Renglones del semáforo: un alumno por renglón con su semana en cuadritos. */
function BoardList({ rows, today, className = "mt-2" }: { rows: BoardRow[]; today: string; className?: string }) {
  return (
    <ul className={cn("divide-y divide-border", className)}>
      {rows.map(({ a, days, level, done, due }) => (
        <li key={a.id}>
          <Link
            href={`/panel/alumnos/${a.id}`}
            className="flex items-center gap-2.5 py-2 hover:opacity-80"
            aria-label={`${fullName(a)}: ${done} de ${due} esta semana${level === 2 ? ", necesita atención" : level === 1 ? ", ojo" : ""}`}
          >
            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", level === 2 ? "bg-accent" : level === 1 ? "bg-amber-400" : "bg-emerald-500")} aria-hidden />
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-bold text-ink-fg" aria-hidden>
              {initials(a.first_name, a.last_name)}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium" aria-hidden>{fullName(a)}</span>
            <span className="grid shrink-0 grid-cols-7 gap-[3px]" aria-hidden>
              {days.map((d) => (
                <span
                  key={d.date}
                  className={cn(
                    "grid h-4 w-3.5 -skew-x-[8deg] place-items-center rounded-[2px] sm:w-5",
                    { done: "bg-emerald-600", partial: "bg-amber-400", miss: "bg-accent", next: "bg-ink", none: "bg-muted", torneo: "bg-muted" }[d.st],
                    d.date === today && "outline-1 outline-offset-1 outline-fg",
                  )}
                >
                  {d.st === "torneo" ? <Trophy size={10} className="skew-x-[8deg] text-amber-500" /> : null}
                </span>
              ))}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
