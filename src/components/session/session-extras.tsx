"use client";
import { useEffect, useState } from "react";
import { Bandage, Clock, MessageSquareText, Minus, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Field, FormError, Input, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/components/use-form-action";
import { RPE_HINT } from "@/lib/shared/tracking";
import { cn } from "@/lib/utils";
import { addSessionDetails, type DetailsState } from "@/app/app/actions";

const RPE_BAR = ["bg-emerald-500", "bg-emerald-400", "bg-lime-500", "bg-yellow-400", "bg-amber-400", "bg-amber-500", "bg-orange-500", "bg-orange-600", "bg-red-600", "bg-red-800"];
const pill = "cursor-pointer rounded-xl border border-border bg-card text-center has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-accent-fg";

type Extra = "pain" | "minutes" | "comment";

/**
 * Después de guardar en un toque: lo que quiera sumar, opcional. Tocar una barra del esfuerzo
 * lo guarda al instante; molestia, minutos y comentario se abren solo si los toca.
 */
export function SessionExtras({
  scheduledId,
  rpe: savedRpe,
  minutes: savedMinutes,
  comment: savedComment,
  pain: savedPain,
}: {
  scheduledId: string;
  rpe: number | null;
  minutes: number | null;
  comment: string | null;
  pain: boolean;
}) {
  const action = (s: DetailsState, f: FormData) => addSessionDetails(scheduledId, s, f);
  const rpeForm = useFormAction(action);
  const extraForm = useFormAction(action);
  const [rpe, setRpe] = useState<number | null>(savedRpe);
  const [open, setOpen] = useState<Extra | null>(null);
  const [minutes, setMinutes] = useState<number>(savedMinutes ?? 60);
  const saved = extraForm.state?.ok && !extraForm.pending;
  useEffect(() => {
    if (extraForm.state?.ok) setOpen(null);
  }, [extraForm.state]);

  return (
    <Card className="space-y-4 p-4" data-testid="sumar-detalles">
      <form onSubmit={rpeForm.onSubmit}>
        <fieldset>
          <legend className="flex w-full items-center justify-between">
            <span className="kicker text-accent">Si querés · ¿Qué tan duro fue?</span>
          </legend>
          <FormError message={rpeForm.state?.error} />
          <div className="mt-2 flex h-20 items-end gap-1.5">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="submit"
                name="rpe"
                value={n}
                onClick={() => setRpe(n)}
                disabled={rpeForm.pending}
                aria-label={`Esfuerzo ${n}${RPE_HINT[n] ? `: ${RPE_HINT[n]}` : ""}`}
                aria-pressed={rpe === n}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1"
              >
                <span
                  aria-hidden
                  className={cn(
                    "w-full -skew-x-[10deg] rounded-[2px] transition-opacity",
                    RPE_BAR[n - 1],
                    rpe === null || n <= rpe ? "opacity-100" : "opacity-25",
                    rpe === n && "outline-2 outline-offset-2 outline-fg",
                  )}
                  style={{ height: `${18 + n * 8}%` }}
                />
                <span className={cn("text-[11px] font-bold tabular-nums", rpe === n ? "text-fg" : "text-muted-fg")}>{n}</span>
              </button>
            ))}
          </div>
          <p className="mt-1 h-4 text-right text-xs text-muted-fg" aria-live="polite">
            {rpeForm.pending ? "Guardando…" : rpeForm.state?.ok && rpe ? "Guardado" : ""}
          </p>
        </fieldset>
      </form>

      <div>
        <p className="kicker text-accent">Si querés · ¿Algo para contarle?</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {(
            [
              ["pain", "Molestia", Bandage],
              ["minutes", "Minutos", Clock],
              ["comment", "Comentario", MessageSquareText],
            ] as const
          ).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setOpen(open === k ? null : k)}
              aria-expanded={open === k}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-lg border bg-card px-1 py-2.5 font-condensed text-[12px] font-bold tracking-wide uppercase",
                open === k ? "border-accent" : "border-border",
              )}
            >
              <span aria-hidden className={cn("grid h-8 w-8 place-items-center rounded-full", k === "pain" ? "bg-accent-soft text-accent" : "bg-muted")}>
                <Icon size={16} />
              </span>
              {label}
            </button>
          ))}
        </div>
        {open ? (
          <form key={open} onSubmit={extraForm.onSubmit} className="mt-3 space-y-3">
            <FormError message={extraForm.state?.error} />
            {open === "pain" ? (
              <>
                <input type="hidden" name="pain" value="si" />
                <Field label="¿Dónde?" htmlFor="x_pain_area">
                  <Input id="x_pain_area" name="pain_area" maxLength={80} placeholder="Ej.: lumbar, muñeca izquierda" />
                </Field>
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">¿Qué tan fuerte? (1 a 10)</legend>
                  <div className="grid grid-cols-5 gap-1.5">
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                      <label key={n} className={cn(pill, "py-2.5 font-semibold")}>
                        <input type="radio" name="pain_level" value={n} className="sr-only" aria-label={`Dolor ${n}`} />
                        {n}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <p className="text-xs text-muted-fg">Tu entrenador recibe un aviso.</p>
              </>
            ) : open === "minutes" ? (
              <div className="flex items-center justify-center gap-5">
                <button
                  type="button"
                  aria-label="Menos minutos"
                  onClick={() => setMinutes((m) => Math.max(5, m - 5))}
                  className="grid h-11 w-11 place-items-center rounded-full bg-muted"
                >
                  <Minus size={20} aria-hidden />
                </button>
                <input type="hidden" name="duration" value={minutes} />
                <span className="font-display text-[40px] leading-none font-black italic" aria-live="polite">
                  {minutes}&apos;
                </span>
                <button
                  type="button"
                  aria-label="Más minutos"
                  onClick={() => setMinutes((m) => Math.min(600, m + 5))}
                  className="grid h-11 w-11 place-items-center rounded-full bg-muted"
                >
                  <Plus size={20} aria-hidden />
                </button>
              </div>
            ) : (
              <Field label="Comentario para tu entrenador" htmlFor="x_comment">
                <Textarea id="x_comment" name="comment" rows={2} maxLength={1000} defaultValue={savedComment ?? ""} placeholder="Ej.: reemplacé la barra por mancuernas" />
              </Field>
            )}
            <SubmitButton className="w-full" forcePending={extraForm.pending}>
              Guardar
            </SubmitButton>
          </form>
        ) : null}
        {saved ? <p className="mt-2 text-center text-sm font-semibold text-emerald-700 dark:text-emerald-400">Guardado. Tu entrenador ya lo ve.</p> : null}
        {!open && !saved ? <p className="mt-3 text-center text-[13px] text-muted-fg">Si no tocás nada, ya está todo bien.</p> : null}
        {savedPain ? <p className="mt-2 text-center text-xs text-muted-fg">Ya contaste una molestia en esta sesión.</p> : null}
      </div>
    </Card>
  );
}
