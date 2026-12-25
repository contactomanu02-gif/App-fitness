import Link from "@/components/link";
import { Check, ChevronLeft, ChevronRight, Clock, Dumbbell } from "lucide-react";
import { requireAthlete } from "@/lib/session";
import { Card, EmptyState } from "@/components/ui/card";
import { ExpressIcon } from "@/components/express/express-icon";
import { coverOf } from "@/lib/covers";
import { byExpressType } from "@/lib/shared/express";
import { todayISO, tzOf } from "@/lib/dates";

export const metadata = { title: "Rutinas Express" };

export default async function Page() {
  const { supabase, athlete } = await requireAthlete();
  const [{ data: rows }, { data: logs }] = await Promise.all([
    supabase
      .from("workouts")
      .select("id, name, goal, est_duration_min, express, workout_items(id, sort_order, exercises(video_url))")
      .eq("org_id", athlete.org_id)
      .not("express", "is", null)
      .order("sort_order")
      .order("created_at"),
    supabase.from("express_logs").select("workout_id").eq("athlete_id", athlete.id).eq("done_on", todayISO(undefined, tzOf(athlete))),
  ]);
  // Una rutina recién creada y todavía sin ejercicios no se le muestra al alumno.
  const groups = byExpressType((rows ?? []).filter((r) => r.workout_items.length));
  const done = new Set((logs ?? []).map((l) => l.workout_id));

  return (
    <div className="space-y-5">
      <div>
        <Link href="/app" className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
          <ChevronLeft size={16} /> Hoy
        </Link>
        <h1 className="mt-1 text-[40px]">Rutinas Express</h1>
        <p className="mt-1 text-[15px] text-muted-fg">Son un extra opcional: no reemplazan tu entrenamiento ni quedan pendientes.</p>
      </div>
      {groups.map((g) => (
        <section key={g.v} id={g.v} className="scroll-mt-4" aria-labelledby={`t-${g.v}`}>
          <h2 id={`t-${g.v}`} className="section-title">
            {g.label}
          </h2>
          <ul className="mt-2 space-y-2">
            {g.items.map((r) => (
              <li key={r.id}>
                <Link href={`/app/express/${r.id}`} className="block">
                  <Card className="flex items-center gap-3 p-3 transition hover:border-accent">
                    {done.has(r.id) ? (
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-success text-white">
                        <Check size={20} strokeWidth={3} aria-hidden />
                        <span className="sr-only">Hecha hoy.</span>
                      </span>
                    ) : (
                      <span className="relative grid h-[76px] w-[76px] shrink-0 place-items-center overflow-hidden rounded-md bg-accent-soft text-accent">
                        <ExpressIcon type={g.v} />
                        {coverOf(r.workout_items) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={coverOf(r.workout_items)!} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                        ) : null}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block leading-tight font-semibold">{r.name}</span>
                      {r.goal ? <span className="mt-0.5 block text-[14px] leading-snug text-muted-fg">{r.goal}</span> : null}
                      <span className="mt-1 flex items-center gap-3 text-[14px] font-semibold tabular-nums">
                        {r.est_duration_min ? (
                          <span className="inline-flex items-center gap-1">
                            <Clock size={13} className="text-accent" aria-hidden /> {r.est_duration_min} min
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1">
                          <Dumbbell size={13} className="text-accent" aria-hidden /> {r.workout_items.length} {r.workout_items.length === 1 ? "ejercicio" : "ejercicios"}
                        </span>
                      </span>
                    </span>
                    <ChevronRight size={18} className="shrink-0 text-muted-fg" aria-hidden />
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {groups.length ? null : (
        <Card>
          <EmptyState title="Todavía no hay Rutinas Express" text="Cuando tu entrenador cargue alguna, la vas a ver acá." />
        </Card>
      )}
    </div>
  );
}
