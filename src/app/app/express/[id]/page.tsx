import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAthlete } from "@/lib/session";
import { SessionBadges, SessionBlocks, SessionNotes } from "@/components/session/session-view";
import { ExpressDone } from "@/components/express/express-done";
import { expressType } from "@/lib/shared/express";
import { loadExpress } from "@/lib/session-data";
import { monthStart } from "@/lib/progress";
import { todayISO, tzOf } from "@/lib/dates";

export const metadata = { title: "Rutina Express" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, athlete } = await requireAthlete();
  const today = todayISO(undefined, tzOf(athlete));
  const [data, { data: logs }] = await Promise.all([
    loadExpress(supabase, id, athlete.id, athlete.org_id),
    supabase.from("express_logs").select("workout_id, done_on").eq("athlete_id", athlete.id).gte("done_on", monthStart(today)),
  ]);
  if (!data) notFound();
  const { w, items, photoOf } = data;
  const type = expressType(w.express);

  return (
    <div className="space-y-4">
      <Link href={`/app/express#${w.express}`} className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
        <ChevronLeft size={16} /> Rutinas Express
      </Link>
      <div>
        <p className="kicker text-muted-fg">{type?.label}</p>
        <h1 className="mt-1 text-[40px]">{w.name}</h1>
        <SessionBadges pct={null} minutes={w.est_duration_min} count={items.length} focus={[]} />
        {w.goal ? <p className="mt-3 text-sm">{w.goal}</p> : null}
        {type?.tip ? <p className="mt-1 text-sm text-muted-fg">{type.tip}</p> : null}
      </div>
      <SessionNotes notes={w.notes} />
      <SessionBlocks items={items} photoOf={photoOf} tipFor={() => null} />
      <ExpressDone id={w.id} doneToday={(logs ?? []).some((l) => l.workout_id === w.id && l.done_on === today)} month={logs?.length ?? 0} />
      <p className="text-center text-sm text-muted-fg">
        Si algo te duele, frená y{" "}
        <Link href="/app/perfil#molestias" className="font-semibold text-accent">
          avisá la molestia
        </Link>
        .
      </p>
    </div>
  );
}
