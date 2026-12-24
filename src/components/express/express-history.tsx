import { shortDate } from "@/lib/dates";
import { expressType } from "@/lib/shared/express";
import type { Progress } from "@/components/progress/progress-view";
import { ExpressIcon } from "./express-icon";

/** Las últimas Rutinas Express que hizo (Progreso del alumno y del entrenador). */
export function ExpressHistory({ express, empty }: { express: Progress["express"]; empty: string }) {
  if (!express.total) return <p className="text-sm text-muted-fg">{empty}</p>;
  return (
    <div data-testid="express-historial">
      <p className="text-sm text-muted-fg">
        <b className="text-fg tabular-nums">{express.month}</b> este mes · <b className="text-fg tabular-nums">{express.total}</b> en total
      </p>
      <ul className="mt-2 divide-y divide-border">
        {express.recent.map((l) => (
          <li key={l.id} className="flex items-center gap-3 py-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
              <ExpressIcon type={l.express} size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">{l.name}</span>
              <span className="block text-xs text-muted-fg">
                {[expressType(l.express)?.label, l.minutes ? `${l.minutes} min` : null].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="shrink-0 text-sm text-muted-fg tabular-nums">{shortDate(l.done_on)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
