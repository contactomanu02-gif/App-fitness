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
  // iPhone: para mostrar el campo donde se escribe, Safari corre la página entera aunque no se
  // desplace, y a veces no la devuelve al cerrar el teclado (falla de iOS 26). En las pantallas de la
  // app (.shell) la posición correcta es arriba de todo: si quedó corrida y nadie está escribiendo, vuelve.
  useEffect(() => {
    const vv = window.visualViewport;
    let timers: number[] = [];
    const reset = () => {
      if (isField(document.activeElement)) return;
      const shell = document.querySelector(".shell");
      if (shell && getComputedStyle(shell).overflowY === "hidden") {
        const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (window.scrollY > max + 1 || (vv?.offsetTop ?? 0) > 1) window.scrollTo(0, 0);
        return;
      }
      const y = Math.min(window.scrollY, Math.max(0, document.documentElement.scrollHeight - window.innerHeight));
      window.scrollTo(window.scrollX, y + 1);
      window.scrollTo(window.scrollX, y);
    };
    const later = () => {
      timers.forEach(clearTimeout);
      timers = [60, 350].map((ms) => window.setTimeout(reset, ms));
    };
    const onFocusOut = (e: FocusEvent) => {
      if (isField(e.target as Element)) later();
    };
    // Fuera de las pantallas con .shell (ingresar, registro) solo se reacomoda al soltar un campo
    const onShift = () => {
      if (document.querySelector(".shell")) later();
    };
    document.addEventListener("focusout", onFocusOut);
    vv?.addEventListener("resize", onShift);
    vv?.addEventListener("scroll", onShift);
    window.addEventListener("scroll", onShift, { passive: true });
    window.addEventListener("pageshow", onShift);
    document.addEventListener("visibilitychange", onShift);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("focusout", onFocusOut);
      vv?.removeEventListener("resize", onShift);
      vv?.removeEventListener("scroll", onShift);
      window.removeEventListener("scroll", onShift);
      window.removeEventListener("pageshow", onShift);
      document.removeEventListener("visibilitychange", onShift);
    };
  }, []);
  return null;
}
