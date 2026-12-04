"use client";
import { useEffect } from "react";

const isField = (el: Element | null) =>
  !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el as HTMLElement).isContentEditable);

// Zoom fijo: Safari de iPhone ignora "user-scalable=no", así que el gesto de pellizcar
// se cancela acá (el CSS touch-action ya lo frena en iOS 13+ y Android).
export function ZoomLock() {
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    const opts = { passive: false } as const;
    document.addEventListener("gesturestart", stop, opts);
    document.addEventListener("gesturechange", stop, opts);
    const multi = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    document.addEventListener("touchmove", multi, opts);
    return () => {
      document.removeEventListener("gesturestart", stop);
      document.removeEventListener("gesturechange", stop);
      document.removeEventListener("touchmove", multi);
    };
  }, []);
  // iPhone: al cerrarse el teclado, Safari a veces deja la pantalla "corrida" (falla de iOS 26).
  // La barra de abajo ya no depende de eso (va "pegada" al final del contenido, no flotando sobre
  // la ventana); igual, cuando el teclado se va se le pide a Safari que reacomode la pantalla.
  useEffect(() => {
    let timers: number[] = [];
    const reset = () => {
      if (isField(document.activeElement)) return;
      const x = window.scrollX;
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const y = Math.min(window.scrollY, max);
      window.scrollTo(x, y + 1);
      window.scrollTo(x, y);
    };
    const later = () => {
      timers.forEach(clearTimeout);
      timers = [60, 350].map((ms) => window.setTimeout(reset, ms));
    };
    const onFocusOut = (e: FocusEvent) => {
      if (isField(e.target as Element)) later();
    };
    document.addEventListener("focusout", onFocusOut);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);
  return null;
}
