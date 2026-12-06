"use client";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Field, FormError, Input, Textarea } from "@/components/ui/form";
import { Check, Minus, Plus, X } from "lucide-react";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/components/use-form-action";
import { FINISH_STATUS, RPE_HINT } from "@/lib/shared/tracking";
import { cn } from "@/lib/utils";
import { FINISH_FORM_ID } from "@/components/session/kg-box";
import { finishSession, type FinishState } from "../../../actions";

// Barras del medidor de esfuerzo (verde → rojo) y color del número elegido.
const RPE_BAR = ["bg-emerald-500", "bg-emerald-400", "bg-lime-500", "bg-yellow-400", "bg-amber-400", "bg-amber-500", "bg-orange-500", "bg-orange-600", "bg-red-600", "bg-red-800"];
const RPE_TEXT = ["text-emerald-600", "text-emerald-600", "text-lime-600", "text-yellow-600", "text-amber-600", "text-amber-600", "text-orange-600", "text-orange-600", "text-red-600", "text-red-700"];
const STATUS_LOOK: Record<string, { on: string; icon: string }> = {
  done: { on: "has-[:checked]:border-emerald-600 has-[:checked]:bg-success-soft", icon: "bg-emerald-600 text-white" },
  partial: { on: "has-[:checked]:border-amber-500 has-[:checked]:bg-warn-soft", icon: "bg-amber-400 text-black" },
  skipped: { on: "has-[:checked]:border-accent has-[:checked]:bg-accent-soft", icon: "bg-accent-soft text-accent" },
};
const RPE_WORD = ["", "Muy fácil", "Muy fácil", "Fácil", "Fácil", "Moderado", "Algo duro", "Duro", "Muy duro", "Durísimo", "Máximo"];

const pill = "cursor-pointer rounded-xl border border-border bg-card text-center has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-accent-fg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40";

export function FinishForm({ scheduledId, duration, initialStatus }: { scheduledId: string; duration: number | null; initialStatus: string | null }) {
  const { state, onSubmit, pending } = useFormAction((s: FinishState, f: FormData) => finishSession(scheduledId, s, f));
  const [status, setStatus] = useState<string | null>(initialStatus);
  const [pain, setPain] = useState(false);
  const [rpe, setRpe] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<number>(duration ?? 60);
  const skipped = status === "skipped";

  return (
    <form id={FINISH_FORM_ID} onSubmit={onSubmit} className="space-y-4">
      <FormError message={state?.error} />
      <fieldset>
        <legend className="sr-only">Estado</legend>
        <div className="grid grid-cols-3 gap-2">
          {FINISH_STATUS.map((o) => {
            const look = STATUS_LOOK[o.v];
            return (
              <label
                key={o.v}
                className={cn(
                  "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-transparent bg-card px-1 py-3.5 text-center shadow-card transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40",
                  look.on,
                )}
              >
                <input type="radio" name="status" value={o.v} checked={status === o.v} onChange={() => setStatus(o.v)} className="sr-only" />
                <span aria-hidden className={cn("grid h-12 w-12 place-items-center rounded-full", look.icon)}>
                  {o.v === "done" ? <Check size={26} strokeWidth={3} /> : o.v === "partial" ? <span className="font-display text-[22px] font-black">½</span> : <X size={24} strokeWidth={3} />}
                </span>
                <span className="font-condensed text-[13px] leading-tight font-bold tracking-wide uppercase">
                  {o.v === "done" ? (
                    <>
                      <span className="sr-only">Sí, lo hice </span>completo
                    </>
                  ) : o.v === "partial" ? (
                    <>
                      <span className="sr-only">Hice </span>una parte
                    </>
                  ) : (
                    <>
                      No pude<span className="sr-only"> entrenar</span>
                    </>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {status && !skipped ? (
        <Card className="space-y-4 p-4">
          <fieldset>
            <legend className="flex w-full items-center justify-between">
              <span className="kicker text-accent">¿Qué tan duro fue?</span>
              <span className="sr-only">Puntuá del 1 al 10</span>
            </legend>
            <div className="mt-1 flex items-center justify-end gap-2" aria-live="polite">
              {rpe ? (
                <>
                  <span className="text-[13px] font-semibold text-muted-fg">{RPE_WORD[rpe]}</span>
                  <span className={cn("font-display text-[30px] leading-none font-black italic", RPE_TEXT[rpe - 1])}>{rpe}</span>
                </>
              ) : (
                <span className="text-[13px] text-muted-fg">Tocá una barra</span>
              )}
            </div>
            <div className="mt-2 flex h-28 items-end gap-1.5">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <label key={n} className="flex h-full flex-1 cursor-pointer flex-col items-center justify-end gap-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
                  <input type="radio" name="rpe" value={n} onChange={() => setRpe(n)} className="sr-only" aria-label={`Esfuerzo ${n}${RPE_HINT[n] ? `: ${RPE_HINT[n]}` : ""}`} />
                  <span
                    aria-hidden
                    className={cn("w-full -skew-x-[10deg] rounded-[2px] transition-opacity", RPE_BAR[n - 1], rpe === null || n <= rpe ? "opacity-100" : "opacity-25", rpe === n && "outline-2 outline-offset-2 outline-fg")}
                    style={{ height: `${18 + n * 8}%` }}
                  />
                  <span className={cn("text-[12px] font-bold tabular-nums", rpe === n ? "text-fg" : "text-muted-fg")}>{n}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <p className="kicker text-accent">
              <label htmlFor="duration">Minutos</label>
            </p>
            <div className="mt-2 flex items-center justify-center gap-5">
              <button type="button" aria-label="Menos minutos" onClick={() => setMinutes((m) => Math.max(5, (m || 0) - 5))} className="grid h-11 w-11 place-items-center rounded-full bg-muted text-xl font-bold active:scale-95">
                <Minus size={20} aria-hidden />
              </button>
              <span className="inline-flex items-baseline">
                <input
                  id="duration"
                  name="duration"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={600}
                  value={minutes || ""}
                  onChange={(e) => setMinutes(Number(e.target.value) || 0)}
                  aria-label="Duración (minutos)"
                  // «font: inherit» de globals.css le gana a las clases: el tamaño va en style.
                  style={{ fontSize: 40, lineHeight: 1, fontWeight: 900, fontStyle: "italic", fontStretch: "62%" }}
                  className="w-[3.2ch] bg-transparent text-right font-display outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                />
                <span className="font-display text-[40px] leading-none font-black italic">&apos;</span>
              </span>
              <button type="button" aria-label="Más minutos" onClick={() => setMinutes((m) => Math.min(600, (m || 0) + 5))} className="grid h-11 w-11 place-items-center rounded-full bg-muted text-xl font-bold active:scale-95">
                <Plus size={20} aria-hidden />
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {status ? (
        <>
          <Field label={skipped ? "¿Por qué no la pudiste hacer?" : "Comentario para tu entrenador (opcional)"} htmlFor="comment">
            <Textarea id="comment" name="comment" rows={2} maxLength={1000} placeholder={skipped ? "Ej.: viaje, me sentía mal, no tuve tiempo…" : "Ej.: reemplacé la barra por mancuernas"} />
          </Field>

          <Card className="space-y-3 p-4">
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">¿Dolor o molestia?</legend>
              <div className="grid grid-cols-2 gap-2">
                <label className={cn(pill, "py-3 font-medium")}>
                  <input type="radio" name="pain" value="no" checked={!pain} onChange={() => setPain(false)} className="sr-only" />
                  No
                </label>
                <label className={cn(pill, "py-3 font-medium")}>
                  <input type="radio" name="pain" value="si" checked={pain} onChange={() => setPain(true)} className="sr-only" />
                  Sí
                </label>
              </div>
            </fieldset>
            {pain ? (
              <>
                <Field label="¿Dónde?" htmlFor="pain_area">
                  <Input id="pain_area" name="pain_area" maxLength={80} placeholder="Ej.: lumbar, muñeca izquierda" />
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
            ) : null}
          </Card>

          <SubmitButton size="lg" className="w-full" forcePending={pending}>Guardar</SubmitButton>
        </>
      ) : null}
    </form>
  );
}
