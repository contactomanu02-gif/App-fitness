"use client";
import { useEffect, useRef, useState } from "react";

/** Formulario de cierre de la sesión: los recuadros de kilos de cada ejercicio se mandan con él. */
export const FINISH_FORM_ID = "cierre-sesion";

/**
 * Recuadro rojo de kilos en la tarjeta del ejercicio: el alumno anota con cuántos kilos lo hizo
 * mientras entrena. Se guarda al marcar «¿Hiciste el entrenamiento?» (va con ese formulario) y,
 * mientras tanto, queda en el celular por si cierra o recarga la página.
 */
export function KgBox({ scheduledId, itemId, name, initial, hint, perHand }: { scheduledId: string; itemId: string; name: string; initial: number | null; hint: string | null; perHand: boolean }) {
  const key = `kg:${scheduledId}:${itemId}`;
  const [kg, setKg] = useState(initial === null ? "" : String(initial).replace(".", ","));
  const input = useRef<HTMLInputElement>(null);
  const shown = useRef(kg);
  useEffect(() => {
    try {
      // Con internet lento puede anotar antes de que termine de cargar la página: React no se entera
      // de ese texto, así que se toma del recuadro y se guarda como si lo escribiera ahora.
      const typed = input.current?.value ?? "";
      if (typed.trim() && typed !== shown.current) {
        setKg(typed);
        localStorage.setItem(key, typed);
        return;
      }
      const saved = localStorage.getItem(key);
      if (saved && initial === null) setKg(saved);
    } catch {}
  }, [key, initial]);
  const change = (v: string) => {
    shown.current = v;
    setKg(v);
    try {
      if (v.trim()) localStorage.setItem(key, v);
      else localStorage.removeItem(key);
    } catch {}
  };
  const filled = kg.trim() !== "";
  return (
    <label
      className={`flex w-[84px] shrink-0 self-start flex-col items-center rounded-xl border-2 px-1 pt-1 pb-1.5 ${filled ? "border-accent bg-accent text-accent-fg" : "border-accent text-accent"}`}
      data-testid="kg-box"
    >
      <span className="text-center font-condensed text-[11px] leading-tight font-bold tracking-[0.06em] uppercase">
        {filled ? "Tus kilos" : hint ? "Kilos sugeridos" : "¿Kilos?"}
        {perHand ? <span className="block text-[10px] normal-case">c/mano</span> : null}
      </span>
      <input
        ref={input}
        name={`kg_${itemId}`}
        form={FINISH_FORM_ID}
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        value={kg}
        onChange={(e) => change(e.target.value)}
        // «Listo» del teclado: solo lo cierra. Sin esto, el Enter manda el formulario y cierra la sesión.
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          e.currentTarget.blur();
        }}
        placeholder={hint ?? "—"}
        aria-label={`Kilos en ${name}`}
        className={`w-full bg-transparent text-center font-display text-[22px] leading-tight font-extrabold outline-none ${filled ? "placeholder:text-accent-fg/50" : "placeholder:text-accent/45"}`}
      />
    </label>
  );
}

/** Sesión ya cerrada: borra los kilos que habían quedado guardados en el celular. */
export function ClearKgDrafts({ scheduledId }: { scheduledId: string }) {
  useEffect(() => {
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith(`kg:${scheduledId}:`)) localStorage.removeItem(k);
    } catch {}
  }, [scheduledId]);
  return null;
}
