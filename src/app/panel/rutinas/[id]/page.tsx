import Link from "@/components/link";
import { notFound } from "next/navigation";
import { CalendarDays, ChevronLeft, Clock, Send } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requireStaff } from "@/lib/session";
import { ImportedNotice } from "@/components/claude/imported-notice";
import { Badge, Card } from "@/components/ui/card";
import { WEEKDAYS, PROGRAM_STATUS } from "@/lib/programs";
import { labelOf } from "@/lib/athletes";
import { fullName } from "@/lib/utils";
import { ProgramForm } from "../program-form";
import { tagLabel } from "@/lib/routine-tags";
import { loadWorkoutPreview } from "@/lib/session-data";
import { StudentPreview } from "@/components/session/student-preview";
import { ViewToggle } from "@/components/session/view-toggle";
import { AddBlockButton, AddSessionMenu, AssignedControls, BlockHeader, CopyWeekForm, ProgramActions, WeekIntensity } from "./parts";

export const metadata = { title: "Planificación" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ importada?: string; vista?: string; semana?: string; sesion?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const imported = sp.importada === "1";
  const student = sp.vista === "alumno";
  const { supabase, org } = await requireStaff();
  const [{ data: program }, { data: templates }] = await Promise.all([
    supabase
      .from("programs")
      .select(
        "id, name, goal, description, tags, status, athlete_id, start_date, athletes(first_name, last_name), program_blocks(id, name, goal, weeks, sort_order, created_at), workouts(id, name, block_id, week_index, day_index, sort_order, est_duration_min, intensity_pct, workout_items(id))",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.from("workouts").select("id, name").eq("org_id", org.id).is("program_id", null).is("athlete_id", null).is("express", null).order("name"),
  ]);
  if (!program) notFound();

  const blocks = [...program.program_blocks].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  const cell = (blockId: string, w: number, d: number) =>
    program.workouts
      .filter((x) => x.block_id === blockId && x.week_index === w && x.day_index === d)
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const total = program.workouts.length;
  // Intensidad de la semana: la que comparten todas sus sesiones (si no coinciden, queda vacía).
  const weekIntensity = (blockId: string, w: number) => {
    const vals = [...new Set(program.workouts.filter((x) => x.block_id === blockId && x.week_index === w).map((x) => x.intensity_pct))];
    return vals.length === 1 ? vals[0] : null;
  };

  // «Vista alumno»: una semana por vez y una sesión por vez, como la ve el alumno (así el servidor arma poco).
  const weeks = blocks.flatMap((b) =>
    Array.from({ length: b.weeks }, (_, i) => ({ key: `${b.id}:${i + 1}`, block: b, week: i + 1 })).filter((x) => program.workouts.some((y) => y.block_id === b.id && y.week_index === x.week)),
  );
  const pickedWeek = student ? weeks.find((x) => x.key === sp.semana) ?? weeks[0] : undefined;
  const weekSessions = pickedWeek
    ? program.workouts
        .filter((x) => x.block_id === pickedWeek.block.id && x.week_index === pickedWeek.week)
        .sort((a, b) => (a.day_index ?? 9) - (b.day_index ?? 9) || a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    : [];
  const pickedSession = weekSessions.find((x) => x.id === sp.sesion) ?? weekSessions[0];
  const preview = pickedSession ? await loadWorkoutPreview(supabase, pickedSession.id, org.id, program.athlete_id) : null;
  const studentHref = (week?: string, session?: string) =>
    `/panel/rutinas/${program.id}?vista=alumno${week ? `&semana=${encodeURIComponent(week)}` : ""}${session ? `&sesion=${session}` : ""}`;
  const weekLabel = (x: (typeof weeks)[number]) => `${blocks.length > 1 ? `${x.block.name} · ` : ""}Semana ${x.week}`;

  return (
    <div>
      <Link href={program.athlete_id ? `/panel/alumnos/${program.athlete_id}` : "/panel/rutinas"} className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
        <ChevronLeft size={16} /> {program.athlete_id ? "Alumno" : "Rutinas"}
      </Link>
      {imported ? <ImportedNotice /> : null}
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[40px]">{program.name}</h1>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {program.athlete_id && program.athletes ? (
              <Badge tone="accent">Asignada a {fullName(program.athletes)}</Badge>
            ) : (
              <Badge>Plantilla</Badge>
            )}
            {program.athlete_id ? <Badge>{labelOf(PROGRAM_STATUS, program.status)}</Badge> : null}
            <Badge>{total === 1 ? "1 sesión" : `${total} sesiones`}</Badge>
            {program.tags.map((t) => (
              <Badge key={t}>{tagLabel(t)}</Badge>
            ))}
          </div>
          {program.goal ? <p className="mt-2 text-sm text-muted-fg">{program.goal}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!program.athlete_id ? (
            <Link href={`/panel/rutinas/${program.id}/asignar`} className={buttonVariants({ size: "sm" })}>
              <Send size={15} /> Asignar
            </Link>
          ) : (
            <Link href={`/panel/alumnos/${program.athlete_id}/calendario${program.start_date ? `?mes=${program.start_date.slice(0, 7)}` : ""}`} className={buttonVariants({ size: "sm" })}>
              <CalendarDays size={15} /> Ver calendario
            </Link>
          )}
          <ProgramActions programId={program.id} athleteName={program.athlete_id && program.athletes ? program.athletes.first_name : null} />
        </div>
      </div>

      <div className="mt-4">
        <ViewToggle editHref={`/panel/rutinas/${program.id}`} studentHref={studentHref()} student={student} />
      </div>

      {student ? (
        <div className="mt-5 space-y-4">
          {weeks.length ? (
            <>
              <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
                <div className="flex w-max gap-1.5" role="list" aria-label="Semanas">
                  {weeks.map((x) => {
                    const on = x.key === pickedWeek?.key;
                    const pct = weekIntensity(x.block.id, x.week);
                    return (
                      <Link
                        key={x.key}
                        role="listitem"
                        href={studentHref(x.key)}
                        scroll={false}
                        aria-current={on ? "true" : undefined}
                        className={`rounded-full border px-3 py-1.5 text-sm whitespace-nowrap ${on ? "border-accent bg-accent text-white" : "border-border bg-card text-muted-fg hover:text-fg"}`}
                      >
                        {weekLabel(x)}
                        {pct ? <span className="opacity-80"> · {pct}%</span> : null}
                      </Link>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5" role="list" aria-label="Sesiones de la semana">
                {weekSessions.map((x) => {
                  const on = x.id === pickedSession?.id;
                  return (
                    <Link
                      key={x.id}
                      role="listitem"
                      href={studentHref(pickedWeek?.key, x.id)}
                      scroll={false}
                      aria-current={on ? "true" : undefined}
                      className={`max-w-full rounded-lg border px-3 py-2 text-left text-sm ${on ? "border-fg bg-fg text-bg" : "border-border bg-card hover:border-fg/40"}`}
                    >
                      <span className="block text-[10px] font-bold tracking-[0.14em] uppercase opacity-70">{WEEKDAYS.find((d) => d.v === x.day_index)?.label}</span>
                      <span className="line-clamp-1 font-semibold">{x.name}</span>
                    </Link>
                  );
                })}
              </div>
              {preview && pickedWeek && pickedSession ? (
                <StudentPreview
                  data={preview}
                  kicker={`${weekLabel(pickedWeek)} · ${WEEKDAYS.find((d) => d.v === pickedSession.day_index)?.label ?? ""}`}
                  athleteName={program.athlete_id ? program.athletes?.first_name ?? null : null}
                />
              ) : null}
            </>
          ) : (
            <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-fg">Esta planificación todavía no tiene sesiones.</p>
          )}
        </div>
      ) : (
        <>
      {program.athlete_id ? <AssignedControls programId={program.id} status={program.status} startDate={program.start_date} /> : null}

      <details className="group mt-4">
        <summary className="cursor-pointer text-sm font-medium text-accent">Editar nombre, objetivo, etiquetas y notas</summary>
        <Card className="mt-3 max-w-2xl p-5">
          <ProgramForm program={program} />
        </Card>
      </details>
      {program.description ? <p className="mt-3 max-w-2xl text-sm whitespace-pre-line">{program.description}</p> : null}

      <div className="mt-6 space-y-5">
        {blocks.map((b, bi) => (
          <Card key={b.id} className="overflow-hidden" data-testid="bloque">
            <BlockHeader block={b} first={bi === 0} last={bi === blocks.length - 1} />
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
                <thead>
                  <tr className="text-xs text-muted-fg">
                    <th className="w-24 px-3 py-2 text-left font-medium">Semana · Intensidad</th>
                    {WEEKDAYS.map((d) => (
                      <th key={d.v} className="px-1.5 py-2 text-left font-medium">{d.short}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: b.weeks }, (_, i) => i + 1).map((w) => (
                    <tr key={w} className="border-t border-border align-top">
                      <th scope="row" className="px-2 py-2 text-left text-xs font-medium text-muted-fg">
                        S{w}
                        <WeekIntensity blockId={b.id} week={w} value={weekIntensity(b.id, w)} />
                      </th>
                      {WEEKDAYS.map((d) => (
                        <td key={d.v} className="px-1 py-1.5" aria-label={`Semana ${w}, ${d.label}`}>
                          <div className="flex min-h-14 flex-col gap-1">
                            {cell(b.id, w, d.v).map((x) => (
                              <Link
                                key={x.id}
                                href={`/panel/rutinas/sesion/${x.id}`}
                                className="block rounded-lg bg-accent-soft px-2 py-1.5 text-xs text-accent hover:opacity-80"
                              >
                                <span className="line-clamp-2 font-medium">{x.name}</span>
                                <span className="mt-0.5 flex items-center gap-1 opacity-80">
                                  {x.workout_items.length} ej.
                                  {x.intensity_pct ? ` · ${x.intensity_pct}%` : ""}
                                  {x.est_duration_min ? (
                                    <>
                                      <Clock size={10} /> {x.est_duration_min}′
                                    </>
                                  ) : null}
                                </span>
                              </Link>
                            ))}
                            <AddSessionMenu programId={program.id} blockId={b.id} week={w} day={d.v} dayLabel={`${d.label}, semana ${w}`} templates={templates ?? []} />
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {b.weeks > 1 ? (
              <div className="border-t border-border px-4 py-3">
                <CopyWeekForm blockId={b.id} weeks={b.weeks} />
              </div>
            ) : null}
          </Card>
        ))}
      </div>
      <div className="mt-4">
        <AddBlockButton programId={program.id} />
      </div>
        </>
      )}
    </div>
  );
}
