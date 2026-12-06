import Link from "@/components/link";
import { notFound } from "next/navigation";
import { CalendarClock, ChevronLeft, Plus } from "lucide-react";
import { requireStaff } from "@/lib/session";
import { addDays, shortDate, todayISO } from "@/lib/dates";
import { fullName, cn } from "@/lib/utils";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { FormNotice } from "@/components/ui/form";
import { buttonVariants } from "@/components/ui/button";
import { fmtKg } from "@/lib/progress";
import { perHandName, refOf } from "@/lib/intensity";
import { PCT_TABLE, RETEST_DAYS, agoText, change, pctTable, retestStatus } from "@/lib/max-test";
import { athleteMaxTests } from "@/lib/max-test-data";

export const metadata = { title: "Test de máximos" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ guardado?: string }> }) {
  const { id } = await params;
  const { guardado } = await searchParams;
  const { supabase, org } = await requireStaff();
  const [{ data: a }, tests] = await Promise.all([
    supabase.from("athletes").select("id, first_name, last_name").eq("id", id).eq("org_id", org.id).maybeSingle(),
    athleteMaxTests(supabase, id),
  ]);
  if (!a) notFound();
  const today = todayISO();
  const last = tests[0] ?? null;
  const status = retestStatus(last?.tested_on ?? null, today);

  // Máximo vigente de cada ejercicio (el último test donde aparece) y cuánto cambió respecto del anterior.
  type Cur = { exId: string; name: string; max: number; kg: number; reps: number; date: string; prev: number | null };
  const current = new Map<string, Cur>();
  for (const t of tests) {
    for (const r of t.results) {
      const c = current.get(r.exercise_id);
      if (!c) current.set(r.exercise_id, { exId: r.exercise_id, name: r.name, max: r.est_max_kg, kg: r.weight_kg, reps: r.reps, date: t.tested_on, prev: null });
      else if (c.prev === null && t.tested_on < c.date) c.prev = r.est_max_kg;
    }
  }
  const list = [...current.values()].sort((x, y) => x.name.localeCompare(y.name, "es"));

  return (
    <div className="mx-auto max-w-4xl">
      <Link href={`/panel/alumnos/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
        <ChevronLeft size={16} /> {fullName(a)}
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[40px]">Test de máximos</h1>
          <p className="mt-1 text-sm text-muted-fg">El máximo (1RM) de cada básico. De acá salen los kilos de cada % en las sesiones de {a.first_name}.</p>
        </div>
        <Link href={`/panel/alumnos/${id}/maximos/nuevo`} className={buttonVariants({ size: "sm" })}>
          <Plus size={15} /> {last ? "Cargar re-test" : "Cargar test"}
        </Link>
      </div>

      {guardado ? <div className="mt-4"><FormNotice message="Test guardado. Los kilos sugeridos ya se calculan con estos máximos." /></div> : null}

      {!last ? (
        <Card className="mt-5">
          <EmptyState
            title="Todavía no le tomaste el test"
            text="Anotá kilos y repeticiones de los básicos (sentadilla, peso muerto, press plano, polea al pecho…). Con 1 repetición es el máximo real; con 2 a 10 lo calculo. Después repetilo al terminar cada bloque."
            action={<Link href={`/panel/alumnos/${id}/maximos/nuevo`} className={buttonVariants()}>Cargar test</Link>}
          />
        </Card>
      ) : (
        <>
          <div
            className={cn("mt-5 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm", status.due ? "border-warn/40 bg-warn-soft" : "border-border bg-card")}
            data-testid="estado-retest"
          >
            <CalendarClock size={18} className={cn("mt-0.5 shrink-0", status.due ? "text-warn" : "text-accent")} />
            <p>
              Último test {agoText(status.days!)} ({shortDate(last.tested_on)}).{" "}
              {status.due ? (
                <b>Ya toca el re-test: repetilo para que los kilos sigan su progreso.</b>
              ) : (
                <>Re-test sugerido desde el <b>{shortDate(addDays(last.tested_on, RETEST_DAYS))}</b>, al terminar el bloque.</>
              )}
            </p>
          </div>

          <Card className="mt-4 overflow-hidden">
            <CardHeader title="Máximos y kilos de cada %" subtitle="Redondeado a lo que se puede cargar. Con mancuernas, los kilos son de cada mano." />
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full min-w-[720px] text-sm" data-testid="tabla-maximos">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="px-5 py-2.5 font-medium text-muted-fg">Ejercicio</th>
                    <th className="px-3 py-2.5 text-right font-medium">Máximo</th>
                    {PCT_TABLE.map((p) => (
                      <th key={p} className="px-2 py-2.5 text-right font-medium text-muted-fg tabular-nums">{p}%</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.map((m) => {
                    const step = refOf(m.name)?.perHand || perHandName(m.name) ? 1 : 2.5;
                    const ch = change(m.prev, m.max);
                    return (
                      <tr key={m.exId} className="border-t border-border">
                        <td className="px-5 py-2.5">
                          <p className="font-medium">{m.name}</p>
                          <p className="text-xs text-muted-fg">
                            {fmtKg(m.kg)} kg × {m.reps} · {shortDate(m.date)}
                            {ch ? <span className={ch.kg > 0 ? "text-success" : ch.kg < 0 ? "text-danger" : ""}> · {ch.kg > 0 ? "+" : ""}{fmtKg(ch.kg)} kg ({ch.pct > 0 ? "+" : ""}{ch.pct}%)</span> : null}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-display text-xl font-extrabold whitespace-nowrap tabular-nums">{fmtKg(m.max)} kg</td>
                        {pctTable(m.max, step).map((c) => (
                          <td key={c.pct} className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">{fmtKg(c.kg)}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="mt-4">
            <CardHeader title="Tests anteriores" />
            <ul className="divide-y divide-border border-t border-border">
              {tests.map((t) => (
                <li key={t.id}>
                  <Link href={`/panel/alumnos/${id}/maximos/${t.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-muted/60">
                    <div className="min-w-0">
                      <p className="font-medium">{shortDate(t.tested_on)}</p>
                      <p className="truncate text-sm text-muted-fg">{t.results.map((r) => `${r.name} ${fmtKg(r.est_max_kg)}`).join(" · ")}</p>
                      {t.notes ? <p className="truncate text-sm">“{t.notes}”</p> : null}
                    </div>
                    <span className="shrink-0 text-sm text-accent">Editar</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      <p className="mt-4 text-xs text-muted-fg">
        Cómo se usa: en cada sesión con %, {a.first_name} ve los kilos sugeridos calculados con su máximo de este test (y en los ejercicios parecidos, con una proporción del básico). Si después anota kilos al terminar una sesión, se ajusta solo con lo más nuevo. {a.first_name} no ve esta página.
      </p>
    </div>
  );
}
