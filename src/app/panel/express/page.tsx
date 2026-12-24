import Link from "@/components/link";
import { Clock, Dumbbell } from "lucide-react";
import { requireStaff } from "@/lib/session";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/confirm-action";
import { ExpressIcon } from "@/components/express/express-icon";
import { byExpressType } from "@/lib/shared/express";
import { addDays, shortDate, todayISO } from "@/lib/dates";
import { fullName } from "@/lib/utils";
import { removeFromExpress } from "./actions";
import { AddExpressForm, NewExpressForm } from "./forms";

export const metadata = { title: "Rutinas Express" };

const DAYS = 30;

export default async function Page() {
  const { supabase, org } = await requireStaff();
  const [{ data: rows }, { data: logs }, { data: loose }] = await Promise.all([
    supabase
      .from("workouts")
      .select("id, name, goal, est_duration_min, express, workout_items(id)")
      .eq("org_id", org.id)
      .not("express", "is", null)
      .order("sort_order")
      .order("created_at"),
    supabase
      .from("express_logs")
      .select("workout_id, name, done_on, athlete_id, athletes(first_name, last_name)")
      .eq("org_id", org.id)
      .gte("done_on", addDays(todayISO(), -DAYS))
      .order("done_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("workouts").select("id, name").eq("org_id", org.id).is("program_id", null).is("athlete_id", null).is("express", null).order("name"),
  ]);
  const times = new Map<string, number>();
  const people = new Map<string, { name: string; n: number; last: string; on: string }>();
  for (const l of logs ?? []) {
    if (l.workout_id) times.set(l.workout_id, (times.get(l.workout_id) ?? 0) + 1);
    const p = people.get(l.athlete_id);
    if (p) p.n++;
    else if (l.athletes) people.set(l.athlete_id, { name: fullName(l.athletes), n: 1, last: l.name, on: l.done_on });
  }
  const groups = byExpressType(rows ?? []);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <h1 className="text-[40px]">Rutinas Express</h1>
        <p className="text-sm text-muted-fg">Rutinas cortas y opcionales que tus alumnos ven en el inicio de su app. No quedan pendientes ni bajan el cumplimiento. Tocá una para editarla.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {groups.map((g) => (
          <Card key={g.v}>
            <CardHeader title={g.label} />
            <ul className="divide-y divide-border px-5 pb-3">
              {g.items.map((r) => {
                const n = times.get(r.id) ?? 0;
                return (
                  <li key={r.id} className="flex items-center gap-3 py-2.5">
                    <Link href={`/panel/rutinas/sesion/${r.id}`} className="flex min-w-0 flex-1 items-center gap-3 hover:opacity-80">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                        <ExpressIcon type={g.v} size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block leading-tight font-semibold">{r.name}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[13px] text-muted-fg tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Clock size={13} aria-hidden /> {r.est_duration_min} min
                          </span>
                          {r.workout_items.length ? (
                            <span className="inline-flex items-center gap-1">
                              <Dumbbell size={13} aria-hidden /> {r.workout_items.length}
                              <span className="sr-only">ejercicios</span>
                            </span>
                          ) : (
                            <span className="font-semibold text-warn">Sin ejercicios: no se muestra</span>
                          )}
                          {n ? <span className="font-semibold text-success">{n === 1 ? "1 vez" : `${n} veces`}</span> : null}
                        </span>
                      </span>
                    </Link>
                    <ConfirmAction onConfirm={removeFromExpress.bind(null, r.id)} label="Quitar" confirmLabel="Sí, quitar" question="¿Quitarla de Express? Queda en Sesiones sueltas." variant="ghost" />
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="Quiénes las usan" subtitle={`Últimos ${DAYS} días`} />
        {people.size ? (
          <ul className="divide-y divide-border px-5 pb-3">
            {[...people.entries()]
              .sort((a, b) => b[1].n - a[1].n)
              .map(([id, p]) => (
                <li key={id}>
                  <Link href={`/panel/alumnos/${id}/progreso#express`} className="flex items-center gap-3 py-2.5 hover:opacity-80">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.name}</span>
                      <span className="block truncate text-sm text-muted-fg">
                        Última: {p.last}, {shortDate(p.on)}
                      </span>
                    </span>
                    <span className="font-display text-[26px] leading-none font-extrabold tabular-nums">{p.n}</span>
                  </Link>
                </li>
              ))}
          </ul>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-fg">Cuando un alumno haga alguna, la vas a ver acá.</p>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Nueva rutina" subtitle="Se arma con el editor de siempre" />
          <div className="px-5 pb-5">
            <NewExpressForm />
          </div>
        </Card>
        <Card>
          <CardHeader title="Usar una que ya tenés" subtitle="De tus sesiones sueltas" />
          <div className="px-5 pb-5">
            <AddExpressForm workouts={loose ?? []} />
          </div>
        </Card>
      </div>
    </div>
  );
}
