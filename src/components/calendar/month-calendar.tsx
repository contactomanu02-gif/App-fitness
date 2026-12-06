"use client";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "@/components/link";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, Dumbbell, Plane, Moon, CalendarPlus, Plus, Trash2, Pencil, Check, Trophy, X } from "lucide-react";
import { Ring } from "@/components/ui/ring";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Field, FormError, FormNotice, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/components/use-form-action";
import { EVENT_KINDS, SCHEDULE_STATUS } from "@/lib/shared/calendar";
import { labelOf } from "@/lib/shared/athletes";
import { longDate, monthGrid, monthLabel, monthOf, shiftMonth } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { StarInput, Stars } from "@/components/stars";
import { AssignDaySheet, type AssignConfig } from "./assign-day-sheet";

export type CalSession = {
  id: string;
  workoutId: string;
  date: string;
  name: string;
  status: string;
  program: string | null;
  items: number;
  /** Calendario general del entrenador: de quién es. */
  athlete?: string;
  /** Semana de torneo y no hecha: registrarla es opcional (no se pinta en rojo). */
  optional?: boolean;
};
export type CalEvent = {
  id: string;
  kind: string;
  title: string;
  start_date: string;
  end_date: string;
  location: string | null;
  notes: string | null;
  importance: number | null;
  editable: boolean;
  athlete?: string;
};
type State = { error?: string; ok?: string } | undefined;

const EVENT_ICON = { torneo: Trophy, viaje: Plane, descanso: Moon, otro: CalendarPlus } as const;
const EVENT_TONE: Record<string, string> = {
  torneo: "bg-amber-400 text-black dark:bg-amber-400 dark:text-black",
  viaje: "bg-sky-500 text-white",
  descanso: "bg-violet-500 text-white",
  otro: "bg-slate-500 text-white",
};

/** Compu: color suave de fondo del día según lo que tiene (la competencia manda). */
function dayTone(sessions: CalSession[], events: CalEvent[], past: boolean) {
  if (events.some((e) => e.kind === "torneo")) return "md:bg-amber-400/25 md:dark:bg-amber-400/20";
  if (sessions.length && sessions.every((s) => s.status === "done")) return "md:bg-emerald-500/20";
  if (sessions.length && past && !sessions.some(isDone) && sessions.every((s) => s.optional)) return "md:bg-muted/60";
  if (sessions.length) return "md:bg-red-600/12 md:dark:bg-red-500/20";
  if (events.some((e) => e.kind === "viaje")) return "md:bg-sky-500/15";
  if (events.length) return "md:bg-violet-500/12";
  return "";
}

const isDone = (s: CalSession) => s.status === "done" || s.status === "partial";

/** Celular: el cuadrito entero se pinta y lleva su ícono, así no hace falta leyenda. */
function dayPaint(sessions: CalSession[], events: CalEvent[], past: boolean) {
  const comp = events.some((e) => e.kind === "torneo");
  const done = sessions.length > 0 && sessions.every(isDone);
  const missed = past && sessions.length > 0 && !done;
  // Semana de torneo: lo que no se registró queda gris (es opcional), nunca en rojo.
  const optional = missed && sessions.every((s) => isDone(s) || s.optional);
  if (comp) return { cls: "bg-amber-400 text-black", Icon: Trophy, extra: sessions.length ? (done ? Check : Dumbbell) : null };
  if (done) return { cls: "bg-emerald-600 text-white", Icon: Check, extra: null };
  if (optional) return { cls: "bg-muted text-muted-fg", Icon: Dumbbell, extra: null };
  if (missed) return { cls: "border-2 border-dashed border-accent text-accent", Icon: X, extra: null };
  if (sessions.length) return { cls: "bg-ink text-ink-fg", Icon: Dumbbell, extra: null };
  const ev = events[0];
  if (ev) return { cls: EVENT_TONE[ev.kind] ?? EVENT_TONE.otro, Icon: EVENT_ICON[ev.kind as keyof typeof EVENT_ICON] ?? CalendarPlus, extra: null };
  return null;
}

export function MonthCalendar({
  month,
  today,
  sessions: initialSessions,
  events,
  basePath,
  sessionBase,
  sessionKey = "id",
  canMove,
  onMove,
  assign,
  onSaveEvent,
  onDeleteEvent,
  team,
}: {
  month: string;
  today: string;
  sessions: CalSession[];
  events: CalEvent[];
  /** URL de esta página, para navegar de mes con ?mes= */
  basePath: string;
  /** Las sesiones enlazan a `${sessionBase}${s[sessionKey]}` */
  sessionBase: string;
  sessionKey?: "id" | "workoutId";
  canMove?: boolean;
  onMove?: (id: string, date: string) => Promise<{ error?: string }>;
  /** Tocar un día abre «Asignar» (sesión o planificación) para ese día. */
  assign?: AssignConfig;
  onSaveEvent?: (eventId: string | null, s: State, f: FormData) => Promise<State>;
  onDeleteEvent?: (id: string) => Promise<void>;
  /** Calendario de todos los alumnos: cada día muestra una ruedita con cuántos entrenan y cuántos cumplieron. */
  team?: boolean;
}) {
  const [sessions, setSessions] = useState(initialSessions);
  useEffect(() => setSessions(initialSessions), [initialSessions]);
  const [selected, setSelected] = useState<string>(monthOf(today) === month ? today : `${month}-01`);
  const [error, setError] = useState<string | null>(null);
  const [eventForm, setEventForm] = useState<{ event: CalEvent | null; date: string } | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const closeSheet = useCallback(() => setSheet(null), []);
  const [, start] = useTransition();
  const weeks = useMemo(() => monthGrid(month), [month]);

  const sessionHref = (s: CalSession) => `${sessionBase}${s[sessionKey]}`;
  const sessionsOn = (d: string) => sessions.filter((s) => s.date === d);
  const eventsOn = (d: string) => events.filter((e) => e.start_date <= d && e.end_date >= d);

  const move = (id: string, date: string) => {
    const prev = sessions;
    if (prev.find((s) => s.id === id)?.date === date) return;
    setSessions((list) => list.map((s) => (s.id === id ? { ...s, date } : s)));
    setError(null);
    start(async () => {
      const r = await onMove!(id, date);
      if (r?.error) {
        setSessions(prev);
        setError(r.error);
      }
    });
  };
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const onDragEnd = (e: DragEndEvent) => {
    if (e.over) move(String(e.active.id), String(e.over.id));
  };

  const grid = (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="grid grid-cols-7 border-b border-border text-center text-[11px] font-medium text-muted-fg">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
          <div key={d} className="py-2">
            <span className="md:hidden" aria-hidden>{d[0]}</span>
            <span className="max-md:sr-only">{d}</span>
          </div>
        ))}
      </div>
      {weeks.map((w) => (
        <div key={w[0]} className="grid grid-cols-7 border-b border-border last:border-b-0">
          {w.map((d) => (
            <DayCell
              key={d}
              date={d}
              inMonth={monthOf(d) === month}
              today={d === today}
              past={d < today}
              team={Boolean(team)}
              selected={d === selected}
              onSelect={() => {
                setSelected(d);
                setNotice(null);
                // Día vacío: directo a asignar. Si ya tiene algo, primero se ve qué hay (con el botón «Asignar»).
                if (assign && !sessionsOn(d).length && !eventsOn(d).length) setSheet(d);
              }}
              sessions={sessionsOn(d)}
              events={eventsOn(d)}
              draggable={Boolean(canMove)}
              sessionHref={sessionHref}
            />
          ))}
        </div>
      ))}
    </div>
  );

  const daySessions = sessionsOn(selected);
  const dayEvents = eventsOn(selected);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Link href={`${basePath}?mes=${shiftMonth(month, -1)}`} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Mes anterior">
          <ChevronLeft size={18} />
        </Link>
        <h2 className="font-display text-[26px] leading-none font-extrabold uppercase">{monthLabel(month)}</h2>
        <Link href={`${basePath}?mes=${shiftMonth(month, 1)}`} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Mes siguiente">
          <ChevronRight size={18} />
        </Link>
      </div>
      {error ? <FormError message={error} /> : null}
      {notice ? (
        <div className="mb-3">
          <FormNotice message={notice} />
        </div>
      ) : null}
      {canMove ? (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          {grid}
        </DndContext>
      ) : (
        grid
      )}
      {team ? null : <MonthCount month={month} sessions={sessions} events={events} today={today} />}
      <ul className="mt-2.5 hidden flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-fg md:flex" aria-label="Referencias">
        {[
          ["bg-accent", "Entrenamiento"],
          ["bg-emerald-500", "Hecho"],
          ["bg-amber-400", "Competencia"],
          ["bg-sky-500", "Viaje"],
          ["bg-violet-500", "Descanso"],
        ].map(([c, l]) => (
          <li key={l} className="flex items-center gap-1.5">
            <span className={cn("h-2.5 w-2.5 rounded-full", c)} aria-hidden />
            {l}
          </li>
        ))}
      </ul>
      {assign || canMove ? (
        <p className="mt-2 text-xs text-muted-fg">
          {assign ? "Tocá un día para asignarle una rutina." : ""}
          {canMove ? <span className="hidden md:inline"> Arrastrá una sesión a otro día para moverla.</span> : null}
        </p>
      ) : null}

      <section className="mt-5" aria-label="Día elegido">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="section-title first-letter:uppercase">{longDate(selected)}</h3>
          <div className="flex max-w-full min-w-0 gap-2">
            {assign ? (
              <Button variant="brand" size="sm" onClick={() => setSheet(selected)}>
                <Plus size={15} /> Asignar rutina
              </Button>
            ) : null}
            {onSaveEvent ? (
              <Button variant="outline" size="sm" onClick={() => setEventForm({ event: null, date: selected })}>
                <Plus size={15} /> Evento
              </Button>
            ) : null}
          </div>
        </div>
        <div className="mt-3 space-y-2">
          {dayEvents.map((e) => {
            const Icon = EVENT_ICON[e.kind as keyof typeof EVENT_ICON] ?? CalendarPlus;
            return (
              <Card key={e.id} className="flex items-start gap-3 p-3">
                <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", EVENT_TONE[e.kind])}>
                  <Icon size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{e.athlete ? `${e.athlete} · ` : ""}{e.title}</p>
                  {e.kind === "torneo" ? <Stars value={e.importance} size={15} className="mt-0.5" /> : null}
                  <p className="text-xs text-muted-fg">
                    {labelOf(EVENT_KINDS, e.kind)}
                    {e.start_date !== e.end_date ? ` · del ${e.start_date.slice(8)}/${e.start_date.slice(5, 7)} al ${e.end_date.slice(8)}/${e.end_date.slice(5, 7)}` : ""}
                    {e.location ? ` · ${e.location}` : ""}
                  </p>
                  {e.notes ? <p className="mt-1 text-sm whitespace-pre-line">{e.notes}</p> : null}
                </div>
                {e.editable && onSaveEvent ? (
                  <Button variant="ghost" size="icon" aria-label={`Editar ${e.title}`} onClick={() => setEventForm({ event: e, date: e.start_date })}>
                    <Pencil size={15} />
                  </Button>
                ) : null}
              </Card>
            );
          })}
          {team && daySessions.length ? (
            <Card className="divide-y divide-border p-0" data-testid="dia-alumnos">
              {daySessions.map((s) => (
                <Link key={s.id} href={sessionHref(s)} className="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-bold text-ink-fg" aria-hidden>
                    {initials(s.athlete ?? s.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.athlete ?? s.name}{s.athlete ? <span className="sr-only"> · </span> : null}</span>
                    <span className="block truncate text-xs text-muted-fg">{s.athlete ? `${s.name} · ` : ""}{s.items} {s.items === 1 ? "ejercicio" : "ejercicios"}</span>
                  </span>
                  <StatusMark status={s.status} optional={s.optional} />
                </Link>
              ))}
            </Card>
          ) : null}
          {(team ? [] : daySessions).map((s) => (
            <Link key={s.id} href={sessionHref(s)} className="block">
              <Card className="flex items-center gap-3 p-3 transition-colors hover:bg-muted/40">
                <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", s.status === "done" ? "bg-emerald-600 text-white" : "bg-ink text-ink-fg")}>
                  {s.status === "done" ? <Check size={17} /> : <Dumbbell size={17} />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.name}</p>
                  <p className="text-xs text-muted-fg">
                    {s.athlete ? `${s.athlete} · ` : ""}
                    {s.items} {s.items === 1 ? "ejercicio" : "ejercicios"}
                    {s.program ? ` · ${s.program}` : ""}
                  </p>
                </div>
                {s.optional && (s.status === "skipped" || s.date < today) ? (
                  <Badge>Torneo · opcional</Badge>
                ) : s.status !== "planned" ? (
                  <Badge tone={s.status === "skipped" ? "warn" : "accent"}>{labelOf(SCHEDULE_STATUS, s.status)}</Badge>
                ) : null}
              </Card>
            </Link>
          ))}
          {!dayEvents.length && !daySessions.length ? <p className="text-sm text-muted-fg">Nada agendado este día.</p> : null}
        </div>
      </section>

      {sheet && assign ? (
        <AssignDaySheet
          date={sheet}
          config={assign}
          onClose={closeSheet}
          onDone={(m) => {
            setSelected(sheet);
            setSheet(null);
            setNotice(m);
          }}
          onNewEvent={
            onSaveEvent
              ? () => {
                  setEventForm({ event: null, date: sheet });
                  setSheet(null);
                }
              : undefined
          }
        />
      ) : null}

      {eventForm && onSaveEvent ? (
        <EventDialog
          event={eventForm.event}
          date={eventForm.date}
          onSave={onSaveEvent}
          onDelete={onDeleteEvent}
          onClose={() => setEventForm(null)}
        />
      ) : null}
    </div>
  );
}

function DayCell({
  date,
  inMonth,
  today,
  past,
  team,
  selected,
  onSelect,
  sessions,
  events,
  draggable,
  sessionHref,
}: {
  date: string;
  inMonth: boolean;
  today: boolean;
  past: boolean;
  team: boolean;
  selected: boolean;
  onSelect: () => void;
  sessions: CalSession[];
  events: CalEvent[];
  draggable: boolean;
  sessionHref: (s: CalSession) => string;
}) {
  const { setNodeRef, isOver } = useDroppableSafe(date, draggable);
  const day = Number(date.slice(8));
  const paint = team ? null : dayPaint(sessions, events, past);
  const doneN = sessions.filter(isDone).length;
  const comp = events.some((e) => e.kind === "torneo");
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative min-h-13 border-r border-border p-0.5 last:border-r-0 md:min-h-28 md:p-1.5",
        dayTone(sessions, events, past),
        team && comp && "max-md:bg-amber-400/80",
        !inMonth && "opacity-45",
        selected && "ring-2 ring-accent ring-inset",
        isOver && "bg-accent-soft",
      )}
      data-date={date}
    >
      <button
        type="button"
        onClick={onSelect}
        className="absolute inset-0 z-0"
        aria-label={`${longDate(date)}${sessions.length ? `, ${sessions.length} ${sessions.length === 1 ? "sesión" : "sesiones"}` : ""}${sessions.length && doneN ? ` (${doneN} ${doneN === 1 ? "hecha" : "hechas"})` : ""}${events.length ? `, ${events.map((e) => e.title).join(", ")}` : ""}`}
        aria-pressed={selected}
      />
      {/* Celular: cuadrito pintado con ícono (un alumno) o ruedita con cuántos entrenan (todos). */}
      {paint ? (
        <div className={cn("pointer-events-none absolute inset-[3px] z-10 grid place-items-center rounded-[4px] md:hidden", paint.cls, selected && "inset-[5px]")} aria-hidden>
          <span className="flex items-center gap-0.5">
            <paint.Icon size={paint.extra ? 14 : 17} strokeWidth={2.5} />
            {paint.extra ? <paint.extra size={12} strokeWidth={2.5} /> : null}
          </span>
        </div>
      ) : null}
      {team && sessions.length ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-1 z-10 grid place-items-center md:hidden" aria-hidden>
          <Ring value={(doneN / sessions.length) * 100} size={28} stroke={3.5} tone="stroke-emerald-500" track={comp ? "stroke-white/60" : "stroke-muted"}>
            <span className="text-[11px] font-bold">{sessions.length}</span>
          </Ring>
        </div>
      ) : null}
      {team && comp && !sessions.length ? (
        <Trophy size={15} className="pointer-events-none absolute right-1 bottom-1.5 z-10 md:hidden" aria-hidden />
      ) : null}
      <span
        className={cn(
          "pointer-events-none relative z-20 grid place-items-center rounded-full md:h-6 md:w-6 md:text-xs",
          "max-md:absolute max-md:top-[5px] max-md:left-[6px] max-md:text-[10px] max-md:leading-none max-md:font-semibold",
          today ? "max-md:h-4 max-md:w-4 max-md:left-[4px] max-md:top-[4px] bg-accent font-bold text-white" : paint ? "max-md:opacity-80" : sessions.length || events.length ? "font-semibold" : inMonth ? "max-md:text-muted-fg" : "text-muted-fg",
        )}
      >
        {day}
      </span>
      <div className="relative z-10 mt-1 hidden space-y-1 md:block">
        {events.map((e) => (
          <div key={e.id} className={cn("pointer-events-none truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium", EVENT_TONE[e.kind])}>
            {e.kind === "torneo" ? <b className="mr-1" aria-label={`Importancia ${e.importance ?? 3} de 5`}>{e.importance ?? 3}★</b> : null}
            {e.athlete ? `${e.athlete} · ` : ""}
            {e.title}
          </div>
        ))}
        {sessions.slice(0, sessions.length > 4 ? 3 : 4).map((s) => (
          <SessionChip key={s.id} s={s} draggable={draggable} href={sessionHref(s)} past={past} />
        ))}
        {sessions.length > 4 ? <p className="pointer-events-none px-1 text-[11px] font-medium text-muted-fg">+{sessions.length - 3} más</p> : null}
      </div>
    </div>
  );
}

/** Tres contadores del mes (solo los días de este mes): hechos, por hacer y competencias. */
function MonthCount({ month, sessions, events, today }: { month: string; sessions: CalSession[]; events: CalEvent[]; today: string }) {
  const mine = sessions.filter((s) => monthOf(s.date) === month);
  const done = mine.filter(isDone).length;
  const left = mine.filter((s) => s.status === "planned" && s.date >= today).length;
  const comps = events.filter((e) => e.kind === "torneo" && (monthOf(e.start_date) === month || monthOf(e.end_date) === month)).length;
  const tiles = [
    { n: done, label: done === 1 ? "hecho" : "hechos", Icon: Check, tone: "text-emerald-600" },
    { n: left, label: "por hacer", Icon: Dumbbell, tone: "text-fg" },
    { n: comps, label: comps === 1 ? "torneo" : "torneos", Icon: Trophy, tone: "text-amber-500" },
  ];
  return (
    <ul className="mt-2.5 grid grid-cols-3 gap-2" aria-label="Este mes" data-testid="cuenta-mes">
      {tiles.map((t) => (
        <li key={t.label} className="rounded-xl border border-border bg-card px-3 py-2">
          <span className="flex items-center gap-1.5">
            <t.Icon size={17} strokeWidth={2.5} className={t.tone} aria-hidden />
            <span className="font-display text-[24px] leading-none font-extrabold">{t.n}</span>
          </span>
          <span className="mt-0.5 block text-[11px] leading-tight text-muted-fg">{t.label}</span>
        </li>
      ))}
    </ul>
  );
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

/** Tilde verde (hecha), medio (en parte), cruz (no la hizo) o puntito gris (pendiente). */
function StatusMark({ status, optional }: { status: string; optional?: boolean }) {
  const label = labelOf(SCHEDULE_STATUS, status);
  if (optional && status === "skipped") return <Trophy size={16} className="shrink-0 text-amber-500" aria-label={`${label} (torneo, opcional)`} />;
  if (status === "done") return <Check size={18} strokeWidth={3} className="shrink-0 text-emerald-600" aria-label={label} />;
  if (status === "partial") return <span className="shrink-0 text-sm font-bold text-emerald-600" aria-label={label}>½</span>;
  if (status === "skipped") return <X size={18} strokeWidth={3} className="shrink-0 text-accent" aria-label={label} />;
  return <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-muted-fg/40" aria-label={label} role="img" />;
}

function useDroppableSafe(id: string, enabled: boolean) {
  const d = useDroppable({ id, disabled: !enabled });
  return enabled ? d : { setNodeRef: () => {}, isOver: false };
}

function SessionChip({ s, draggable, href, past }: { s: CalSession; draggable: boolean; href: string; past: boolean }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: s.id, disabled: !draggable });
  return (
    <Link
      ref={setNodeRef}
      href={href}
      {...(draggable ? { ...listeners, ...attributes } : {})}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={cn(
        "block truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium",
        s.status === "done" ? "bg-emerald-600 text-white" : s.optional && (s.status === "skipped" || past) ? "bg-muted text-muted-fg" : "bg-accent text-accent-fg",
        draggable && "cursor-grab touch-none",
        isDragging && "relative z-50 shadow-lg",
      )}
      data-testid="chip-sesion"
      title={s.athlete ? `${s.athlete} · ${s.name}` : s.name}
    >
      {s.athlete ? <b className="mr-1">{s.athlete.split(" ")[0]}</b> : null}
      {s.name}
    </Link>
  );
}

function EventDialog({
  event,
  date,
  onSave,
  onDelete,
  onClose,
}: {
  event: CalEvent | null;
  date: string;
  onSave: (eventId: string | null, s: State, f: FormData) => Promise<State>;
  onDelete?: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const { state, onSubmit, pending } = useFormAction((s: State, f: FormData) => onSave(event?.id ?? null, s, f));
  const [deleting, startDelete] = useTransition();
  const [kind, setKind] = useState(event?.kind ?? "torneo");
  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-center md:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={event ? "Editar evento" : "Nuevo evento"} className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-card p-5 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-xl md:rounded-3xl">
        <h2 className="mb-4 font-semibold">{event ? "Editar evento" : "Nuevo evento"}</h2>
        <form onSubmit={onSubmit} className="space-y-3">
          <FormError message={state?.error} />
          <div className="grid grid-cols-[130px_1fr] gap-2">
            <Field label="Tipo" htmlFor="ev-kind">
              <Select id="ev-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                {EVENT_KINDS.map((k) => (
                  <option key={k.v} value={k.v}>{k.label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Nombre" htmlFor="ev-title">
              <Input id="ev-title" name="title" defaultValue={event?.title} required maxLength={120} placeholder="Ej.: Abierto del club" />
            </Field>
          </div>
          {kind === "torneo" ? (
            <Field label="Importancia" htmlFor="ev-importance" hint="Cuanto más importante, más se baja la carga antes para llegar descansado.">
              <StarInput id="ev-importance" defaultValue={event?.importance} />
            </Field>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <Field label="Desde" htmlFor="ev-start">
              <Input id="ev-start" name="start_date" type="date" defaultValue={event?.start_date ?? date} required />
            </Field>
            <Field label="Hasta" htmlFor="ev-end">
              <Input id="ev-end" name="end_date" type="date" defaultValue={event?.end_date ?? date} />
            </Field>
          </div>
          <Field label="Lugar" htmlFor="ev-loc">
            <Input id="ev-loc" name="location" defaultValue={event?.location ?? ""} maxLength={120} />
          </Field>
          <Field label="Notas" htmlFor="ev-notes">
            <Textarea id="ev-notes" name="notes" defaultValue={event?.notes ?? ""} maxLength={1000} className="min-h-16" />
          </Field>
          <div className="flex items-center gap-2 pt-1">
            <SubmitButton forcePending={pending}>Guardar evento</SubmitButton>
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            {event && onDelete ? (
              <Button
                type="button"
                variant="ghost"
                className="ml-auto text-danger"
                disabled={deleting}
                onClick={() => startDelete(async () => { await onDelete(event.id); onClose(); })}
              >
                <Trash2 size={15} /> Borrar
              </Button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
