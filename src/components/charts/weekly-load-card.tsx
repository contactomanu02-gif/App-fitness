import { AlertTriangle } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { WeeklyLoadChart } from "@/components/charts/weekly-load-chart";
import type { LoadWarning, LoadWeek } from "@/lib/weekly-load";

/** Tarjeta de carga semanal con los avisos (falta descarga antes de un torneo, subida fuerte). */
export function WeeklyLoadCard({ weeks, warnings, className }: { weeks: LoadWeek[]; warnings: LoadWarning[]; className?: string }) {
  const any = weeks.some((w) => w.planned > 0);
  return (
    <Card className={className} data-testid="carga-semanal">
      <CardHeader
        title="Carga semanal"
        subtitle="Series × % de intensidad de cada semana. Sirve para ver la periodización y que baje antes de cada torneo."
      />
      <div className="px-4 pb-4">
        {any ? (
          <>
            {warnings.length ? (
              <ul className="mb-3 space-y-1.5">
                {warnings.map((w) => (
                  <li key={`${w.kind}-${w.week}`} className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
                    <span>{w.text}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <WeeklyLoadChart weeks={weeks} />
          </>
        ) : (
          <p className="py-6 text-center text-sm text-muted-fg">Cuando le asignes una planificación, vas a ver acá la carga de cada semana.</p>
        )}
      </div>
    </Card>
  );
}
