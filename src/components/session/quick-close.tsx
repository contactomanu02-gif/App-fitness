"use client";
import Link from "@/components/link";
import { Check, X } from "lucide-react";
import { useFormAction } from "@/components/use-form-action";
import { FormError } from "@/components/ui/form";
import { finishSession, type FinishState } from "@/app/app/actions";

const opt =
  "flex flex-col items-center gap-1.5 rounded-lg border border-border bg-card px-1 py-3 font-condensed text-[12.5px] font-bold tracking-wide uppercase transition active:scale-[0.98] disabled:opacity-60";

/**
 * Marcar desde el inicio una sesión que quedó sin registrar: «Completo» y «Una parte» se guardan
 * con un toque (minutos previstos, esfuerzo opcional después); «No pude» abre el cierre para el motivo.
 */
export function QuickClose({ scheduledId, name }: { scheduledId: string; name: string }) {
  const { state, onSubmit, pending } = useFormAction((s: FinishState, f: FormData) => finishSession(scheduledId, s, f));
  return (
    <form onSubmit={onSubmit} className="mt-3">
      <FormError message={state?.error} />
      <div className="grid grid-cols-3 gap-2">
        <button type="submit" name="status" value="done" disabled={pending} className={opt} aria-label={`Hice ${name} completo`}>
          <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-emerald-600 text-white">
            <Check size={20} strokeWidth={3} />
          </span>
          {pending ? "Guardando…" : "Completo"}
        </button>
        <button type="submit" name="status" value="partial" disabled={pending} className={opt} aria-label={`Hice una parte de ${name}`}>
          <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-amber-400 font-display text-[18px] font-black text-black">
            ½
          </span>
          Una parte
        </button>
        <Link href={`/app/sesion/${scheduledId}?estado=skipped#cerrar`} className={opt} aria-label={`No pude hacer ${name}`}>
          <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-accent-soft text-accent">
            <X size={19} strokeWidth={3} />
          </span>
          No pude
        </Link>
      </div>
    </form>
  );
}
