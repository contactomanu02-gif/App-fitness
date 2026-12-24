"use client";
import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logExpress, undoExpress } from "@/app/app/express/actions";

/** «La hice»: suma la rutina al historial (una vez por día) y permite deshacer. */
export function ExpressDone({ id, doneToday, month }: { id: string; doneToday: boolean; month: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
    });

  return (
    <div className="space-y-2">
      {doneToday ? (
        <div role="status" className="flex items-center gap-3 rounded-2xl border-2 border-success/40 bg-success-soft px-4 py-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success text-white">
            <Check size={20} strokeWidth={3} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">¡Sumaste un extra!</span>
            <span className="block text-sm text-muted-fg">
              {month === 1 ? "Es tu primera Rutina Express del mes." : `Llevás ${month} Rutinas Express este mes.`}
            </span>
          </span>
          <button type="button" disabled={pending} onClick={() => run(() => undoExpress(id))} className="shrink-0 py-2 text-sm font-semibold text-muted-fg underline-offset-2 hover:underline disabled:opacity-60">
            Deshacer
          </button>
        </div>
      ) : (
        <Button variant="brand" disabled={pending} onClick={() => run(() => logExpress(id))} className="h-[52px] w-full text-[17px]">
          <Check size={18} strokeWidth={3} aria-hidden /> {pending ? "Guardando…" : "La hice"}
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
