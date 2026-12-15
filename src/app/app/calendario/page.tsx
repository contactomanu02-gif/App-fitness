import { requireAthlete } from "@/lib/session";
import { MonthCalendar } from "@/components/calendar/month-calendar";
import { isValidMonth, monthGrid, monthOf, todayISO, tzOf } from "@/lib/dates";
import { loadCalendar } from "@/lib/calendar-data";
import { deleteMyEvent, saveMyEvent } from "../actions";

export const metadata = { title: "Calendario" };

export default async function Page({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const sp = await searchParams;
  const { supabase, athlete, user } = await requireAthlete();
  const today = todayISO(undefined, tzOf(athlete));
  const month = isValidMonth(sp.mes) ? sp.mes : monthOf(today);
  const grid = monthGrid(month);
  const { sessions, events } = await loadCalendar(supabase, athlete.id, grid[0][0], grid.at(-1)![6], user.id);
  return (
    <div>
      <p className="kicker text-muted-fg">Tu temporada</p>
      <h1 className="mt-1 mb-4 text-[40px]">Calendario</h1>
      <MonthCalendar
        month={month}
        today={today}
        sessions={sessions}
        events={events}
        basePath="/app/calendario"
        sessionBase="/app/sesion/"
        onSaveEvent={saveMyEvent}
        onDeleteEvent={deleteMyEvent}
      />
    </div>
  );
}
