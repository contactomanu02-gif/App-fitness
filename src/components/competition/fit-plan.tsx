"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarClock, MoveRight, RotateCcw } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FormError, FormNotice, Input, Select } from "@/components/ui/form";
import { addDays, mondayOf, shortDate } from "@/lib/dates";
import { blockedDays, proposeMoves, type FitComp, type FitSession } from "@/lib/tournament-fit";
import { moveForTournaments, removeForTournaments, restorePlan, shiftPlan } from "@/app/panel/alumnos/[id]/competencias/actions";

type Result = { error?: string; ok?: string } | null;
const KEEP = "";
const REMOVE = "__quitar";

/**
 * «Acomodar la planificación»: cuando se carga un torneo después de asignar la planificación.
 * Mover las sesiones que lo pisan, correr lo que falta o volver a la original.
 */
export function FitPlan({
  athleteId,
  today,
  comps,
  sessions,
  trainingDays,
  changes,
}: {
  athleteId: string;
  today: string;
  comps: FitComp[];
  sessions: FitSession[];
  trainingDays: number[];
  changes: number;
}) {
  const router = useRouter();
  const moves = useMemo(() => proposeMoves(today, sessions, comps, trainingDays), [today, sessions, comps, trainingDays]);
  const blocked = useMemo(() => blockedDays(comps), [comps]);
  const taken = useMemo(() => new Set(sessions.map((s) => s.date)), [sessions]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const targetOf = (id: string, fallback: string | null) => (id in choice ? choice[id] : (fallback ?? KEEP));

  const firstComp = comps.find((c) => c.end_date >= today);
  const [from, setFrom] = useState(firstComp ? mondayOf(firstComp.start_date) : mondayOf(addDays(today, 7)));
  const [weeks, setWeeks] = useState(1);
  const [result, setResult] = useState<Result>(null);
  const [pending, start] = useTransition();

  function run(fn: () => Promise<Result>) {
    setResult(null);
    start(async () => {
      const r = await fn();
      setResult(r);
      if (r?.ok) {
        setChoice({});
        router.refresh();
      }
    });
  }

  const picked = moves.map((m) => ({ id: m.id, date: targetOf(m.id, m.to) }));
  const chosen = picked.filter((m) => m.date !== KEEP && m.date !== REMOVE);
  const removing = picked.filter((m) => m.date === REMOVE).map((m) => m.id);
  const total = chosen.length + removing.length;

  async function apply(): Promise<Result> {
    const done: string[] = [];
    if (chosen.length) {
      const r = await moveForTournaments(athleteId, chosen);
      if (r.error) return r;
      done.push(chosen.length === 1 ? "1 sesión movida" : `${chosen.length} sesiones movidas`);
    }
    if (removing.length) {
      const r = await removeForTournaments(athleteId, removing);
      if (r.error) return r;
      done.push(removing.length === 1 ? "1 sesión quitada" : `${removing.length} sesiones quitadas`);
    }
    return { ok: `Listo: ${done.join(" y ")}.${removing.length ? " Si cambiás de idea, «Volver a la original» las devuelve." : " La planificación sigue completa."}` };
  }
  const stuck = moves.filter((m) => !m.to);

  return (
    <Card id="acomodar" className="scroll-mt-20">
      <CardHeader
        title="Acomodar la planificación"
        subtitle="Para torneos que cargás después de asignar la planificación. Lo que ya entrenó no se toca y siempre podés volver atrás."
      />
      <div className="space-y-5 px-5 pb-5">
        <section>
          <h3 className="flex items-center gap-2 font-semibold">
            <MoveRight size={16} className="text-accent" aria-hidden /> Sesiones que pisan un torneo
          </h3>
          {moves.length ? (
            <>
              <p className="mt-1 text-sm text-muted-fg">
                Te propongo el día libre más cercano de esa semana. Nunca el día antes de un torneo importante (activación) ni el día después de uno grande (recuperación). Si no conviene hacerla, la podés quitar: queda guardada.
              </p>
              <ul className="mt-2 divide-y divide-border rounded-md border border-border">
                {moves.map((m) => {
                  const monday = mondayOf(m.from);
                  const options = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter(
                    (d) => d >= today && d !== m.from && !blocked.has(d) && (!taken.has(d) || d === m.to),
                  );
                  return (
                    <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5" data-testid="mover-sesion">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{m.name}</span>
                        <span className="block text-sm text-muted-fg">
                          <span className="capitalize">{shortDate(m.from)}</span>: {m.kind === "torneo" ? `juega ${m.comp.title}` : `día antes de ${m.comp.title} (activación)`}
                        </span>
                      </span>
                      <ArrowRight size={15} className="hidden text-muted-fg sm:block" aria-hidden />
                      <Select
                        aria-label={`Nuevo día para ${m.name}`}
                        value={targetOf(m.id, m.to)}
                        onChange={(e) => setChoice((c) => ({ ...c, [m.id]: e.target.value }))}
                        className="h-9 w-full text-sm sm:w-60"
                      >
                        {options.map((d) => (
                          <option key={d} value={d}>
                            Pasarla al {shortDate(d)}
                          </option>
                        ))}
                        <option value={REMOVE}>Quitarla por el torneo</option>
                        <option value={KEEP}>Dejarla ese día</option>
                      </Select>
                    </li>
                  );
                })}
              </ul>
              {stuck.length ? (
                <p className="mt-2 text-sm text-warn">
                  {stuck.length === 1 ? "Una sesión no tiene" : `${stuck.length} sesiones no tienen`} día libre esa semana. Podés quitarla, dejarla o correr la planificación (abajo).
                </p>
              ) : null}
              <Button
                className="mt-3"
                disabled={pending || !total}
                onClick={() => run(apply)}
              >
                <MoveRight size={16} /> {pending ? "Guardando…" : buttonLabel(chosen.length, removing.length)}
              </Button>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted-fg" data-testid="sin-choques">
              Ninguna sesión pendiente cae en días de torneo ni el día antes de uno importante.
            </p>
          )}
        </section>

        <section className="border-t border-border pt-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <CalendarClock size={16} className="text-accent" aria-hidden /> Correr la planificación
          </h3>
          <p className="mt-1 text-sm text-muted-fg">
            Para un torneo largo o un viaje: todo lo que falta desde esa fecha se corre para adelante. No se saltea ninguna semana.
          </p>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="text-sm">
              <span className="mb-1 block text-muted-fg">Desde</span>
              <Input type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} className="h-9 w-44" aria-label="Correr desde" />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-muted-fg">Cuánto</span>
              <Select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className="h-9 w-36" aria-label="Semanas para correr">
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "1 semana" : `${n} semanas`}
                  </option>
                ))}
              </Select>
            </label>
            <Button variant="outline" disabled={pending || !from} onClick={() => run(() => shiftPlan(athleteId, from, weeks))}>
              <CalendarClock size={16} /> Correr
            </Button>
          </div>
        </section>

        {changes > 0 ? (
          <section className="border-t border-border pt-4" data-testid="volver-original">
            <h3 className="flex items-center gap-2 font-semibold">
              <RotateCcw size={16} className="text-accent" aria-hidden /> Volver a la planificación original
            </h3>
            <p className="mt-1 text-sm text-muted-fg">
              {changes === 1 ? "1 sesión pendiente tiene" : `${changes} sesiones pendientes tienen`} cambios por torneos (día, % o series, sesiones agregadas o quitadas). Si el torneo se suspende o cambia de fecha, la dejás como estaba.
            </p>
            <Button variant="outline" className="mt-2" disabled={pending} onClick={() => run(() => restorePlan(athleteId))}>
              <RotateCcw size={16} /> Volver a la original
            </Button>
          </section>
        ) : null}

        <div className="space-y-2">
          <FormError message={result?.error} />
          <FormNotice message={result?.ok} />
        </div>
      </div>
    </Card>
  );
}

function buttonLabel(move: number, remove: number) {
  const m = move === 1 ? "Mover 1 sesión" : `Mover ${move} sesiones`;
  const r = remove === 1 ? "quitar 1" : `quitar ${remove}`;
  if (move && remove) return `${m} y ${r}`;
  if (remove) return remove === 1 ? "Quitar 1 sesión" : `Quitar ${remove} sesiones`;
  return m;
}
