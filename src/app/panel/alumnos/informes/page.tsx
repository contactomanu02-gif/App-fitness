import Link from "@/components/link";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { requireStaff } from "@/lib/session";
import { Card, EmptyState } from "@/components/ui/card";
import { MonthSelect } from "@/components/report/report-toolbar";
import { SentBadge } from "@/components/report/sent";
import { isValidMonth, monthLabel, shiftMonth, todayISO } from "@/lib/dates";
import { defaultReportMonth, monthEnd } from "@/lib/report";
import { fullName } from "@/lib/utils";

export const metadata = { title: "Informes del mes" };

/** Todos los alumnos con lo que registraron en el mes, para ir mandando la imagen de a uno. */
export default async function Page({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { supabase, org } = await requireStaff();
  const { mes } = await searchParams;
  const thisMonth = todayISO().slice(0, 7);
  const month = isValidMonth(mes) && mes <= thisMonth ? mes : defaultReportMonth();

  const [{ data: athletes }, { data: done }] = await Promise.all([
    supabase.from("athletes").select("id, first_name, last_name").eq("org_id", org.id).eq("status", "active").order("first_name"),
    supabase
      .from("scheduled_workouts")
      .select("athlete_id")
      .eq("org_id", org.id)
      .in("status", ["done", "partial"])
      .gte("date", `${month}-01`)
      .lte("date", monthEnd(month))
      .limit(1000),
  ]);
  const count = new Map<string, number>();
  for (const r of done ?? []) count.set(r.athlete_id, (count.get(r.athlete_id) ?? 0) + 1);
  const list = (athletes ?? []).map((a) => ({ id: a.id, name: fullName(a), done: count.get(a.id) ?? 0 }));
  const ready = list.filter((a) => a.done).sort((a, b) => b.done - a.done);
  const empty = list.filter((a) => !a.done);
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(thisMonth, -i)).map((m) => ({ v: m, label: monthLabel(m) }));

  const row = (a: (typeof list)[number]) => (
    <li key={a.id}>
      <Link href={`/panel/alumnos/${a.id}/informe?mes=${month}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted/60">
        <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
        <SentBadge athleteId={a.id} month={month} />
        {a.done ? <span className="shrink-0 text-sm text-muted-fg tabular-nums">{a.done === 1 ? "1 sesión" : `${a.done} sesiones`}</span> : null}
        <ChevronRight size={18} className="shrink-0 text-muted-fg" aria-hidden />
      </Link>
    </li>
  );

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/panel/alumnos" className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
        <ChevronLeft size={16} /> Alumnos
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[34px]">Informes del mes</h1>
        <MonthSelect month={month} months={months} basePath="/panel/alumnos/informes" />
      </div>
      <p className="mt-2 text-sm text-muted-fg">Entrá a cada alumno, revisá su imagen y mandásela por WhatsApp.</p>

      <Card className="mt-4 overflow-hidden" data-testid="informes-listos">
        {ready.length ? <ul className="divide-y divide-border">{ready.map(row)}</ul> : <EmptyState title="Sin entrenamientos registrados" text={`Nadie marcó sesiones en ${monthLabel(month).toLowerCase()}.`} />}
      </Card>

      {empty.length ? (
        <details className="group/e mt-6" data-testid="informes-vacios">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-muted-fg [&::-webkit-details-marker]:hidden">
            <span className="font-display text-[19px] font-bold uppercase">Sin registros este mes</span>
            <span className="text-sm">({empty.length})</span>
            <ChevronDown size={18} className="ml-auto transition-transform group-open/e:rotate-180" aria-hidden />
          </summary>
          <Card className="mt-3 overflow-hidden">
            <ul className="divide-y divide-border">{empty.map(row)}</ul>
          </Card>
        </details>
      ) : null}
    </div>
  );
}
