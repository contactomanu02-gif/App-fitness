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
  // iPhone: al cerrarse el teclado, Safari a veces deja la pantalla "corrida" y la barra de abajo
  // (y el encabezado) quedan flotando a mitad de pantalla. Cuando el teclado se va, se fuerza a
  // Safari a reacomodar la pantalla moviendo el desplazamiento 1 px y volviéndolo a su lugar.
  useEffect(() => {
    const vv = window.visualViewport;
    let timers: number[] = [];
    const reset = () => {
      if (isField(document.activeElement)) return;
      const x = window.scrollX;
      const y = window.scrollY;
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
    // Si el teclado ya se cerró pero la pantalla quedó desplazada respecto de la ventana
    const onViewport = () => {
      if (vv && vv.offsetTop > 0 && vv.height >= window.innerHeight - 2 && !isField(document.activeElement)) later();
    };
    document.addEventListener("focusout", onFocusOut);
    vv?.addEventListener("resize", onViewport);
    vv?.addEventListener("scroll", onViewport);
    window.addEventListener("pageshow", later);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("focusout", onFocusOut);
      vv?.removeEventListener("resize", onViewport);
      vv?.removeEventListener("scroll", onViewport);
      window.removeEventListener("pageshow", later);
    };
  }, []);
  return null;
}
