"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CategoryDot } from "@/components/category-badge";
import Link from "@/components/link";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Link2,
  Link2Off,
  Minus,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
  PlayCircle,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Field, FormError, Input, Textarea } from "@/components/ui/form";
import { CATEGORIES } from "@/lib/shared/exercises";
import { labelOf } from "@/lib/shared/athletes";
import { displayLabels, groupLabels } from "@/lib/shared/programs";
import { cn } from "@/lib/utils";
import { saveWorkout } from "../../actions";
import { TagPicker } from "@/components/tag-picker";
import { blocksFrom, durationWarning, estimateMinutes } from "@/lib/duration";
import { splitBlocks, toneOf } from "@/lib/blocks";

export type EditorExercise = {
  id: string;
  name: string;
  category: string;
  equipment: string[];
  video_url: string | null;
  org_id: string | null;
};
type DbItem = {
  id: string;
  exercise_id: string;
  group_label: string | null;
  sets: number | null;
  reps: string | null;
  load: string | null;
  rest_sec: number | null;
  tempo: string | null;
  rpe: number | null;
  notes: string | null;
};
export type EditorWorkout = {
  id: string;
  name: string;
  goal: string | null;
  est_duration_min: number | null;
  intensity_pct: number | null;
  focus: string[];
  tags: string[] | null;
  notes: string | null;
  items: DbItem[];
};

type Item = {
  key: string;
  exercise_id: string;
  linked: boolean;
  sets: string;
  reps: string;
  load: string;
  rest_sec: string;
  tempo: string;
  rpe: string;
  notes: string;
};

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
let seq = 0;
const newKey = () => `k${Date.now().toString(36)}${(seq++).toString(36)}`;

function fromDb(items: DbItem[]): Item[] {
  return items.map((i, idx) => ({
    key: i.id,
    exercise_id: i.exercise_id,
    linked:
      idx > 0 &&
      i.group_label !== null &&
      i.group_label === items[idx - 1].group_label,
    sets: s(i.sets),
    reps: s(i.reps),
    load: s(i.load),
    rest_sec: s(i.rest_sec),
    tempo: s(i.tempo),
    rpe: s(i.rpe),
    notes: s(i.notes),
  }));
}

export function WorkoutEditor({
  workout,
  library,
}: {
  workout: EditorWorkout;
  library: EditorExercise[];
}) {
  const [name, setName] = useState(workout.name);
  const [goal, setGoal] = useState(s(workout.goal));
  const [duration, setDuration] = useState(s(workout.est_duration_min ?? 60));
  const [intensity, setIntensity] = useState(s(workout.intensity_pct));
  const [focus, setFocus] = useState<string[]>(workout.focus);
  const [tags, setTags] = useState<string[]>(workout.tags ?? []);
  const [notes, setNotes] = useState(s(workout.notes));
  const [items, setItems] = useState<Item[]>(() => fromDb(workout.items));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ replace: number | null } | null>(null);
  const [saving, start] = useTransition();

  const exById = useMemo(
    () => new Map(library.map((e) => [e.id, e])),
    [library],
  );
  const labels = displayLabels(groupLabels(items.map((i) => i.linked)));
  // Duración real con los descansos (lib/duration.ts): avisa si la sesión no entra en sus minutos.
  const realMin = useMemo(() => {
    const g = groupLabels(items.map((i) => i.linked));
    const list = items.map((i, k) => {
      const ex = exById.get(i.exercise_id);
      return { name: ex?.name ?? "", category: ex?.category ?? null, sets: Number(i.sets) || 1, reps: i.reps || null, group: g[k] };
    });
    return list.length ? estimateMinutes(blocksFrom(list), Number(intensity) || null) : 0;
  }, [items, exById, intensity]);
  const realWarning = durationWarning(realMin, Number(duration) || 60);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const touch = () => {
    setDirty(true);
    setSavedAt(null);
  };
  const update = (i: number, patch: Partial<Item>) => {
    setItems((list) =>
      list.map((it, k) => (k === i ? { ...it, ...patch } : it)),
    );
    touch();
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    setItems((list) => fixLinks(arrayMove(list, from, to)));
    touch();
  };
  const remove = (i: number) => {
    setItems((list) => fixLinks(list.filter((_, k) => k !== i)));
    touch();
  };
  const pick = (ex: EditorExercise) => {
    if (picker?.replace != null) {
      update(picker.replace, { exercise_id: ex.id });
      setPicker(null);
      return;
    }
    setItems((list) => [
      ...list,
      {
        key: newKey(),
        exercise_id: ex.id,
        linked: false,
        sets: "",
        reps: "",
        load: "",
        rest_sec: "",
        tempo: "",
        rpe: "",
        notes: "",
      },
    ]);
    touch();
  };

  const save = () =>
    start(async () => {
      setError(null);
      const g = groupLabels(items.map((i) => i.linked));
      const res = await saveWorkout(workout.id, {
        name,
        goal,
        est_duration_min: duration,
        intensity_pct: intensity,
        focus,
        notes,
        items: items.map((i, k) => ({
          exercise_id: i.exercise_id,
          group_label: g[k],
          sets: i.sets,
          reps: i.reps,
          load: i.load,
          rest_sec: i.rest_sec,
          tempo: i.tempo,
          rpe: i.rpe,
          notes: i.notes,
        })),
      }, workout.tags ? tags : undefined);
      if (res.error) setError(res.error);
      else {
        setDirty(false);
        setSavedAt(res.savedAt ?? null);
      }
    });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = items.findIndex((i) => i.key === e.active.id);
    const to = items.findIndex((i) => i.key === e.over!.id);
    move(from, to);
  };

  const codes = groupLabels(items.map((i) => i.linked));
  const blocks = splitBlocks(
    items.map((it, k) => ({
      group_label: codes[k],
      sets: Number(it.sets) || null,
      category: exById.get(it.exercise_id)?.category ?? null,
    })),
  );
  // −/+ : si está vacío arranca en un valor razonable; si no, suma o resta y respeta los topes.
  const num = (v: string, d: number, min: number, max: number, start: number) =>
    String(Math.min(max, Math.max(min, Number(v) ? Number(v) + d : start)));

  return (
    <div className="mt-3 pb-24">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_320px] lg:gap-5">
        <div className="space-y-1">
          <Input
            aria-label="Nombre de la sesión"
            value={name}
            onChange={(e) => (setName(e.target.value), touch())}
            maxLength={120}
            className="h-12 border-transparent bg-transparent px-1 font-display text-[26px] font-extrabold uppercase shadow-none focus:border-border focus:bg-card"
            style={{ fontSize: 26 }}
          />
          <Input
            aria-label="Objetivo de la sesión"
            placeholder="Objetivo (opcional)"
            value={goal}
            onChange={(e) => (setGoal(e.target.value), touch())}
            maxLength={300}
            className="h-9 border-transparent bg-transparent px-1 text-sm text-muted-fg shadow-none focus:border-border focus:bg-card"
          />
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Stepper
              id="intensity"
              label="Intensidad (%)"
              caption="Intensidad"
              unit="%"
              value={intensity}
              placeholder="—"
              min={1}
              max={150}
              onChange={(v) => (setIntensity(v), touch())}
              onStep={(d) => (setIntensity((v) => num(v, d, 1, 150, 75)), touch())}
              step={5}
            />
            <Stepper
              id="dur"
              label="Duración (min)"
              caption={items.length ? `≈ ${realMin} con pausas` : "Minutos"}
              unit="′"
              value={duration}
              min={1}
              max={600}
              onChange={(v) => (setDuration(v), touch())}
              onStep={(d) => (setDuration((v) => num(v, d, 1, 600, 60)), touch())}
              step={5}
            />
          </div>
          <div
            role="group"
            aria-label="Enfoque"
            className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0"
          >
            {CATEGORIES.map((c) => {
              const on = focus.includes(c.v);
              return (
                <button
                  key={c.v}
                  type="button"
                  aria-pressed={on}
                  onClick={() => (
                    setFocus((f) =>
                      on ? f.filter((x) => x !== c.v) : [...f, c.v],
                    ),
                    touch()
                  )}
                  className={cn(
                    "shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap",
                    on
                      ? "bg-ink text-ink-fg"
                      : "bg-muted text-muted-fg hover:text-fg",
                  )}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          {workout.tags ? (
            <details className="group">
              <summary className="cursor-pointer text-sm font-medium">
                Etiquetas{" "}
                <span className="font-normal text-muted-fg">{tags.length ? tags.length : "para encontrarla en Rutinas"}</span>
              </summary>
              <div className="mt-2">
                <TagPicker value={tags} onChange={(t) => (setTags(t), touch())} />
              </div>
            </details>
          ) : null}
        </div>
      </div>

      <h2 className="mt-5 flex items-baseline gap-2 font-condensed text-[13px] font-bold tracking-[0.08em] text-muted-fg uppercase">
        Ejercicios <span className="text-fg">{items.length}</span>
        {items.length ? (
          <span className="sr-only" data-testid="real-min">
            ≈ {realMin} min con descansos
          </span>
        ) : null}
      </h2>

      {realWarning ? (
        <p role="status" className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
          {realWarning}
        </p>
      ) : null}

      {items.length ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onDragEnd}
        >
          <SortableContext
            items={items.map((i) => i.key)}
            strategy={verticalListSortingStrategy}
          >
            <div className="mt-2 space-y-3">
              {blocks.map((b, n) => {
                const tone = toneOf(n);
                return (
                  <section
                    key={items[b.items[0].index].key}
                    className="overflow-hidden rounded-xl border border-border bg-card"
                  >
                    <header className={cn("flex items-center gap-2.5 px-3 py-2", tone.soft)}>
                      <span className={cn("grid h-7 w-7 -skew-x-[8deg] place-items-center rounded-md font-display text-lg font-extrabold", tone.solid)}>
                        {b.letter}
                      </span>
                      <span className="flex-1 font-display text-[19px] font-extrabold uppercase">{b.title}</span>
                      <span className={cn("text-[13px] font-bold", tone.text)}>
                        {b.rounds} {b.items.length > 1 ? (b.rounds === 1 ? "vuelta" : "vueltas") : b.rounds === 1 ? "serie" : "series"}
                      </span>
                    </header>
                    <ol className="divide-y divide-border">
                      {b.items.map(({ index: i }) => {
                        const it = items[i];
                        return (
                          <SortableItem
                            key={it.key}
                            item={it}
                            index={i}
                            label={labels[i]}
                            labelClass={tone.text}
                            exercise={exById.get(it.exercise_id)}
                            first={i === 0}
                            last={i === items.length - 1}
                            onChange={(p) => update(i, p)}
                            onMove={(d) => move(i, i + d)}
                            onRemove={() => remove(i)}
                            onReplace={() => setPicker({ replace: i })}
                          />
                        );
                      })}
                    </ol>
                  </section>
                );
              })}
            </div>
          </SortableContext>
        </DndContext>
      ) : (
        <Card className="mt-2 border-dashed">
          <button
            type="button"
            onClick={() => setPicker({ replace: null })}
            className="w-full px-6 py-8 text-center"
          >
            <p className="font-semibold">Sesión vacía</p>
            <p className="mt-1 text-sm text-muted-fg">
              Tocá acá para sumar ejercicios de tu biblioteca.
            </p>
          </button>
        </Card>
      )}

      <button
        type="button"
        onClick={() => setPicker({ replace: null })}
        className="mt-3 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-accent/70 font-condensed text-[15px] font-bold tracking-[0.06em] text-accent uppercase hover:bg-accent/5"
      >
        <Plus size={18} aria-hidden /> Agregar ejercicio
      </button>

      <Field label="Notas para el alumno" htmlFor="wnotes" className="mt-5">
        <Textarea
          id="wnotes"
          value={notes}
          onChange={(e) => (setNotes(e.target.value), touch())}
          maxLength={2000}
          placeholder="Ej.: entrada en calor de 10 minutos antes de empezar."
        />
      </Field>

      <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card/95 px-4 py-3 backdrop-blur md:bottom-0 md:left-[240px]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="min-w-0 text-sm" aria-live="polite">
            {error ? (
              <FormError message={error} />
            ) : dirty ? (
              <span className="text-warn">Cambios sin guardar</span>
            ) : savedAt ? (
              <span className="text-accent">Sesión guardada</span>
            ) : (
              <span className="text-muted-fg">Sin cambios</span>
            )}
          </div>
          <Button onClick={save} disabled={saving || (!dirty && !error)}>
            {saving ? "Guardando…" : "Guardar sesión"}
          </Button>
        </div>
      </div>

      {picker ? (
        <ExercisePicker
          library={library}
          replacing={picker.replace != null}
          addedIds={new Set(items.map((i) => i.exercise_id))}
          onPick={pick}
          onClose={() => setPicker(null)}
        />
      ) : null}
    </div>
  );
}

/** El primer ejercicio nunca puede estar unido "al anterior". */
function fixLinks(list: Item[]) {
  return list.map((it, i) =>
    i === 0 && it.linked ? { ...it, linked: false } : it,
  );
}

const BIG = { fontSize: 16 } as const;

/** Número grande con − y + a los costados (intensidad y duración). */
function Stepper({
  id,
  label,
  caption,
  unit,
  value,
  placeholder,
  min,
  max,
  step,
  onChange,
  onStep,
}: {
  id: string;
  label: string;
  caption: string;
  unit: string;
  value: string;
  placeholder?: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: string) => void;
  onStep: (d: number) => void;
}) {
  const name = label.replace(/ \(.*\)$/, "").toLowerCase();
  const btn =
    "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-fg hover:bg-border active:scale-95";
  return (
    <div className="rounded-xl border border-border bg-card px-1.5 py-2">
      <label htmlFor={id} className="sr-only">{label}</label>
      <div className="flex items-center gap-1">
        <button type="button" className={btn} aria-label={`Menos ${name}`} onClick={() => onStep(-step)}>
          <Minus size={16} aria-hidden />
        </button>
        <div className="flex min-w-0 flex-1 items-baseline justify-center">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            placeholder={placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-full min-w-0 [appearance:textfield] bg-transparent text-center font-display font-extrabold outline-none [&::-webkit-inner-spin-button]:appearance-none"
            style={{ fontSize: 26, lineHeight: 1.1, maxWidth: "3.2ch" }}
          />
          <span className="font-display text-xl font-extrabold">{unit}</span>
        </div>
        <button type="button" className={btn} aria-label={`Más ${name}`} onClick={() => onStep(step)}>
          <Plus size={16} aria-hidden />
        </button>
      </div>
      <p className="mt-0.5 text-center font-condensed text-[11px] font-bold tracking-[0.08em] text-muted-fg uppercase">
        {caption}
      </p>
    </div>
  );
}

function SortableItem({
  item,
  index,
  label,
  labelClass,
  exercise,
  first,
  last,
  onChange,
  onMove,
  onRemove,
  onReplace,
}: {
  item: Item;
  index: number;
  label: string;
  labelClass: string;
  exercise?: EditorExercise;
  first: boolean;
  last: boolean;
  onChange: (p: Partial<Item>) => void;
  onMove: (d: -1 | 1) => void;
  onRemove: () => void;
  onReplace: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.key });
  const [open, setOpen] = useState(false);
  const n = index + 1;
  const small = (
    key: "sets" | "reps",
    lbl: string,
    props: React.InputHTMLAttributes<HTMLInputElement>,
    width: string,
  ) => (
    <input
      value={item[key]}
      onChange={(e) => onChange({ [key]: e.target.value })}
      aria-label={`${lbl} del ejercicio ${n}`}
      placeholder="—"
      className={cn(
        "h-10 rounded-lg border border-border bg-bg px-1 text-center font-bold outline-none focus:border-accent",
        width,
      )}
      style={BIG}
      {...props}
    />
  );
  const field = (key: "load" | "tempo", lbl: string, ph: string, max: number) => (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-muted-fg">{lbl}</span>
      <Input
        value={item[key]}
        onChange={(e) => onChange({ [key]: e.target.value })}
        aria-label={`${lbl} del ejercicio ${n}`}
        placeholder={ph}
        maxLength={max}
        className="h-10 px-2.5"
        style={BIG}
      />
    </label>
  );
  const extra = [item.load, item.tempo ? `tempo ${item.tempo}` : "", item.notes ? "con indicaciones" : ""]
    .filter(Boolean)
    .join(" · ");
  const act = "h-9 gap-1.5 px-2.5 text-[13px]";

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("relative bg-card", isDragging && "z-10 shadow-lg")}
      data-testid="item-sesion"
    >
      <div className="flex items-center gap-2 py-2 pr-1 pl-1.5">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...listeners}
          {...attributes}
          aria-label={`Arrastrar ejercicio ${n}`}
          className="flex h-10 cursor-grab touch-none items-center rounded-md pr-0.5 text-muted-fg/60 hover:bg-muted active:cursor-grabbing"
        >
          <GripVertical size={14} aria-hidden />
          <span className={cn("min-w-7 text-left text-[13px] font-bold", labelClass)}>{label || n}</span>
        </button>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[15px] leading-tight font-semibold">
            {exercise?.name ?? "Ejercicio no disponible"}
          </p>
          {extra ? <p className="truncate text-xs text-muted-fg">{extra}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {small("sets", "Series", { type: "number", inputMode: "numeric", min: 1, max: 50 }, "w-9")}
          <span className="text-xs text-muted-fg" aria-hidden>×</span>
          {small("reps", "Reps / tiempo", { maxLength: 30 }, "w-14")}
        </div>
        <button
          type="button"
          aria-label={`Más opciones del ejercicio ${n}`}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={cn(
            "grid h-10 w-8 shrink-0 place-items-center rounded-md text-muted-fg hover:bg-muted",
            open && "bg-muted text-fg",
          )}
        >
          <MoreHorizontal size={18} aria-hidden />
        </button>
      </div>

      {open ? (
        <div className="space-y-2 border-t border-dashed border-border bg-muted/40 px-3 py-3">
          <div className="grid grid-cols-2 gap-2">
            {field("load", "Carga", "Ej.: 40 kg", 40)}
            {field("tempo", "Tempo", "Ej.: 3-1-1", 20)}
          </div>
          <Textarea
            value={item.notes}
            onChange={(e) => onChange({ notes: e.target.value })}
            aria-label={`Indicaciones del ejercicio ${n}`}
            placeholder="Indicaciones para este ejercicio"
            maxLength={1000}
            className="min-h-14 text-sm"
            style={BIG}
          />
          <div className="flex flex-wrap gap-1">
            {!first ? (
              <Button
                variant="ghost"
                size="sm"
                className={act}
                aria-pressed={item.linked}
                onClick={() => onChange({ linked: !item.linked })}
              >
                {item.linked ? <Link2Off size={15} /> : <Link2 size={15} />}
                {item.linked ? "Separar del anterior" : "Superserie con el anterior"}
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" className={act} onClick={onReplace}>
              <RefreshCw size={15} /> Cambiar ejercicio
            </Button>
            {exercise ? (
              <Link
                href={`/panel/ejercicios/${exercise.id}`}
                target="_blank"
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), act)}
              >
                <PlayCircle size={15} /> Ver ficha
              </Link>
            ) : null}
          </div>
          <div className="flex items-center gap-1 border-t border-border pt-2">
            <Button variant="ghost" size="sm" className={act} aria-label={`Subir ejercicio ${n}`} disabled={first} onClick={() => onMove(-1)}>
              <ArrowUp size={15} /> Subir
            </Button>
            <Button variant="ghost" size="sm" className={act} aria-label={`Bajar ejercicio ${n}`} disabled={last} onClick={() => onMove(1)}>
              <ArrowDown size={15} /> Bajar
            </Button>
            <Button variant="ghost" size="sm" className={cn(act, "ml-auto text-danger")} aria-label={`Quitar ejercicio ${n}`} onClick={onRemove}>
              <Trash2 size={15} /> Quitar
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

function ExercisePicker({
  library,
  replacing,
  addedIds,
  onPick,
  onClose,
}: {
  library: EditorExercise[];
  replacing: boolean;
  addedIds: Set<string>;
  onPick: (e: EditorExercise) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const norm = (t: string) =>
    t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const terms = norm(q).split(/\s+/).filter(Boolean);
  const list = library.filter(
    (e) =>
      (!cat || e.category === cat) &&
      terms.every((t) =>
        norm(`${e.name} ${e.equipment.join(" ")}`).includes(t),
      ),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-center md:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Elegir ejercicio"
        className="flex max-h-[88dvh] w-full max-w-xl flex-col rounded-t-3xl bg-card shadow-xl md:rounded-3xl"
      >
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className="font-semibold">
            {replacing ? "Cambiar por otro ejercicio" : "Agregar ejercicios"}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <X size={18} />
          </Button>
        </div>
        <div className="px-5 pt-2">
          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-fg"
            />
            <Input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nombre o equipamiento"
              aria-label="Buscar en la biblioteca"
              className="pl-10"
            />
          </div>
          <div className="-mx-5 mt-2 flex gap-1.5 overflow-x-auto px-5 pb-2 text-xs">
            <button
              type="button"
              onClick={() => setCat(null)}
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1",
                !cat ? "bg-fg text-bg" : "bg-muted text-muted-fg",
              )}
            >
              Todas
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.v}
                type="button"
                onClick={() => setCat(c.v)}
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-1",
                  cat === c.v ? "bg-fg text-bg" : "bg-muted text-muted-fg",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <ul
          className="flex-1 overflow-y-auto border-t border-border px-2 py-2"
          aria-label="Resultados"
        >
          {list.length ? (
            list.slice(0, 200).map((e) => {
              const added = addedIds.has(e.id);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(e);
                      setJustAdded(e.name);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-muted"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{e.name}</p>
                      <p className="truncate text-xs text-muted-fg">
                        <CategoryDot category={e.category} />{" "}
                        {labelOf(CATEGORIES, e.category)}
                        {e.equipment.length
                          ? ` · ${e.equipment.join(", ")}`
                          : ""}
                      </p>
                    </div>
                    {e.org_id ? <Badge tone="accent">Propio</Badge> : null}
                    {added && !replacing ? <Badge>En la sesión</Badge> : null}
                    <Plus size={16} className="shrink-0 text-accent" />
                  </button>
                </li>
              );
            })
          ) : (
            <li className="px-3 py-8 text-center text-sm text-muted-fg">
              No hay ejercicios con esa búsqueda.
            </li>
          )}
        </ul>
        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <p className="truncate text-sm text-muted-fg" aria-live="polite">
            {justAdded && !replacing
              ? `Agregado: ${justAdded}`
              : "Tocá un ejercicio para sumarlo."}
          </p>
          <Button onClick={onClose}>Listo</Button>
        </div>
      </div>
    </div>
  );
}
