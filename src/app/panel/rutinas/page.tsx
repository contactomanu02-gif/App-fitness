import Link from "@/components/link";
import { Plus, CalendarRange, ListChecks, Sparkles, ClipboardPaste, Zap } from "lucide-react";
import { requireStaff } from "@/lib/session";
import { CategoryBadge } from "@/components/category-badge";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NewSessionForm } from "./new-session-form";
import { RoutineFilterBar } from "./filter-bar";
import { anyFilter, dayOptions, daysLabel, matchesFilters, parseFilters, tagLabel } from "@/lib/routine-tags";
import { maxDaysPerWeek } from "@/lib/programs";

export const metadata = { title: "Rutinas" };

/** % promedio de cada semana de la planificación, en orden (bloque por bloque). */
function weekShape(blocks: { id: string; sort_order: number; created_at: string }[], workouts: { block_id: string | null; week_index: number | null; intensity_pct: number | null }[]) {
  const order = [...blocks].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  const out: number[] = [];
  for (const b of order) {
    const mine = workouts.filter((w) => w.block_id === b.id && w.week_index !== null);
    const weeks = [...new Set(mine.map((w) => w.week_index!))].sort((x, y) => x - y);
    for (const wk of weeks) {
      const pcts = mine.filter((w) => w.week_index === wk && w.intensity_pct).map((w) => w.intensity_pct!);
      out.push(pcts.length ? Math.round(pcts.reduce((a, c) => a + c, 0) / pcts.length) : 0);
    }
  }
  return out;
}

function ShapeBars({ pcts }: { pcts: number[] }) {
  if (!pcts.length || pcts.every((x) => !x)) return null;
  const shown = pcts.slice(0, 16);
  return (
    <span className="flex h-10 w-16 shrink-0 items-end gap-[2px]" role="img" aria-label={`Intensidad por semana: ${shown.map((x) => (x ? `${x}%` : "sin %")).join(", ")}`}>
      {shown.map((x, i) => (
        <span
          key={i}
          className={cn("max-w-2 min-w-[3px] flex-1 -skew-x-[10deg] rounded-[1px]", x && x < 65 ? "bg-muted-fg/40" : "bg-accent")}
          style={{ height: `${x ? Math.max(18, Math.min(100, ((x - 40) / 55) * 100)) : 12}%` }}
        />
      ))}
    </span>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const sessions = sp.tab === "sesiones";
  const filters = parseFilters(sp);
  const { supabase, org } = await requireStaff();

  const [{ data: programs }, { data: workouts }] = await Promise.all([
    supabase
      .from("programs")
      .select("id, name, goal, tags, updated_at, program_blocks(id, weeks, sort_order, created_at), workouts(id, est_duration_min, block_id, week_index, day_index, intensity_pct)")
      .eq("org_id", org.id)
      .is("athlete_id", null)
      .neq("status", "archived")
      .order("updated_at", { ascending: false }),
    supabase
      .from("workouts")
      .select("id, name, goal, est_duration_min, focus, tags, workout_items(id)")
      .eq("org_id", org.id)
      .is("program_id", null)
      .is("athlete_id", null)
      .is("express", null) // las Rutinas Express tienen su propia pantalla
      .order("updated_at", { ascending: false }),
  ]);

  const allPrograms = (programs ?? []).map((p) => ({ ...p, days: maxDaysPerWeek(p.workouts) }));
  const allWorkouts = workouts ?? [];
  const shownPrograms = allPrograms.filter((p) =>
    matchesFilters({ ...p, minutes: p.workouts.map((w) => w.est_duration_min ?? 60) }, filters),
  );
  // «Días por semana» es de las planificaciones: en sesiones sueltas no se aplica.
  const sessionFilters = { ...filters, dias: undefined };
  const shownWorkouts = allWorkouts.filter((w) => matchesFilters({ ...w, minutes: [w.est_duration_min ?? 60] }, sessionFilters));
  const filtering = anyFilter(sessions ? sessionFilters : filters);

  const tabClass = (active: boolean) =>
    cn("flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium", active ? "bg-card shadow-sm text-fg" : "text-muted-fg hover:text-fg");

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-[40px]">Rutinas</h1>
        <div className="flex shrink-0 gap-2">
          <Link href="/panel/claude" aria-label="Armar con Claude" title="Armar con Claude" className={buttonVariants({ variant: "outline", size: "icon" })}>
            <Sparkles size={17} />
          </Link>
          <Link href="/panel/rutinas/pegar" aria-label="Pegar rutina" title="Pegar rutina" className={buttonVariants({ variant: "outline", size: "icon" })}>
            <ClipboardPaste size={17} />
          </Link>
          {!sessions ? (
            <Link href="/panel/rutinas/nueva" aria-label="Nueva planificación" className={buttonVariants()}>
              <Plus size={18} /> <span aria-hidden>Nueva</span>
            </Link>
          ) : null}
        </div>
      </div>

      <div className="mt-4 inline-flex rounded-2xl bg-muted p-1" role="tablist">
        <Link href="/panel/rutinas" role="tab" aria-selected={!sessions} className={tabClass(!sessions)}>
          <CalendarRange size={16} /> Planificaciones <span className="text-muted-fg">{allPrograms.length}</span>
        </Link>
        <Link href="/panel/rutinas?tab=sesiones" role="tab" aria-selected={sessions} className={tabClass(sessions)}>
          <ListChecks size={16} /> Sesiones sueltas <span className="text-muted-fg">{allWorkouts.length}</span>
        </Link>
      </div>

      <RoutineFilterBar
        key={JSON.stringify(filters)}
        tab={sessions ? "sesiones" : undefined}
        filters={sessions ? sessionFilters : filters}
        days={sessions ? undefined : dayOptions(allPrograms)}
      />
      {filtering ? (
        <p className="mt-3 text-sm text-muted-fg" data-testid="resultados">
          {sessions
            ? `${shownWorkouts.length} de ${allWorkouts.length} sesiones`
            : `${shownPrograms.length} de ${allPrograms.length} planificaciones`}
        </p>
      ) : null}

      {!sessions ? (
        shownPrograms.length ? (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {shownPrograms.map((p) => {
              const weeks = p.program_blocks.reduce((s, b) => s + b.weeks, 0);
              return (
                <li key={p.id}>
                  <Link href={`/panel/rutinas/${p.id}`} className="block h-full">
                    <Card className="flex h-full items-center gap-3 p-3.5 transition-colors hover:bg-muted/40">
                      <ShapeBars pcts={weekShape(p.program_blocks, p.workouts)} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-tight">{p.name}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <Badge>{weeks === 1 ? "1 semana" : `${weeks} semanas`}</Badge>
                          {p.days ? <Badge title={daysLabel(p.days)}>{p.days === 1 ? "1 día" : `${p.days} días`}<span className="sr-only"> por semana</span></Badge> : null}
                          <Badge tone="accent">{p.workouts.length === 1 ? "1 sesión" : `${p.workouts.length} sesiones`}</Badge>
                          {p.tags.slice(0, 2).map((t) => (
                            <Badge key={t}>{tagLabel(t)}</Badge>
                          ))}
                          {p.tags.length > 2 ? <Badge>+{p.tags.length - 2}</Badge> : null}
                        </div>
                        {p.goal ? <p className="sr-only">{p.goal}</p> : null}
                      </div>
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : filtering ? (
          <Card className="mt-4">
            <EmptyState title="Ninguna planificación con esos filtros" text="Probá sacando alguno." />
          </Card>
        ) : (
          <Card className="mt-4">
            <EmptyState
              title="Todavía no armaste planificaciones"
              text="Una planificación organiza sesiones por bloques, semanas y días. Por ejemplo: «Pretemporada 8 semanas»."
              action={
                <Link href="/panel/rutinas/nueva" className={buttonVariants()}>
                  <Plus size={18} /> Crear la primera
                </Link>
              }
            />
          </Card>
        )
      ) : (
        <>
          <Card className="mt-4 p-4">
            <NewSessionForm />
          </Card>
          <Link href="/panel/express" className="mt-3 flex items-center gap-2 text-sm font-semibold text-accent">
            <Zap size={16} aria-hidden /> Ver las Rutinas Express
          </Link>
          {shownWorkouts.length ? (
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {shownWorkouts.map((w) => (
                <li key={w.id}>
                  <Link href={`/panel/rutinas/sesion/${w.id}`} className="block h-full">
                    <Card className="h-full p-4 transition-colors hover:bg-muted/40">
                      <p className="font-semibold">{w.name}</p>
                      {w.goal ? <p className="mt-0.5 line-clamp-2 text-sm text-muted-fg">{w.goal}</p> : null}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <Badge tone="accent">{w.workout_items.length === 1 ? "1 ejercicio" : `${w.workout_items.length} ejercicios`}</Badge>
                        {w.est_duration_min ? <Badge>{w.est_duration_min} min</Badge> : null}
                        {w.focus.map((f) => (
                          <CategoryBadge key={f} category={f} />
                        ))}
                        {w.tags.map((t) => (
                          <Badge key={t}>{tagLabel(t)}</Badge>
                        ))}
                      </div>
                    </Card>
                  </Link>
                </li>
              ))}
            </ul>
          ) : filtering ? (
            <Card className="mt-3">
              <EmptyState title="Ninguna sesión con esos filtros" text="Probá sacando alguno." />
            </Card>
          ) : (
            <Card className="mt-3">
              <EmptyState title="Sin sesiones sueltas" text="Guardá acá sesiones que usás seguido (por ejemplo «Activación pre-ronda») para sumarlas rápido a cualquier planificación." />
            </Card>
          )}
        </>
      )}
    </div>
  );
}
