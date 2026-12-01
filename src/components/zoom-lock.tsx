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
  // iPhone: al cerrarse el teclado, Safari a veces deja la pantalla "corrida" (falla conocida de iOS 26)
  // y la barra de abajo y el encabezado quedan flotando a mitad de pantalla.
  // 1) Se le pide a Safari que reacomode la pantalla (mover 1 px y volver).
  // 2) Si igual queda corrida, se mide cuánto y la barra y el encabezado se corren esa misma
  //    distancia (variables --vv-top y --vv-bottom), así quedan siempre en el borde real de la pantalla.
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement.style;
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true; // solo iPhone/iPad
    let timers: number[] = [];
    let raf = 0;
    const set = (top: number, bottom: number) => {
      root.setProperty("--vv-top", `${Math.abs(top) >= 2 ? top : 0}px`);
      root.setProperty("--vv-bottom", `${Math.abs(bottom) >= 2 ? bottom : 0}px`);
    };
    const measure = () => {
      raf = 0;
      // Con el teclado abierto todo se comporta como siempre
      if (!vv || isField(document.activeElement) || Math.abs(vv.scale - 1) > 0.01) return set(0, 0);
      const top = Math.round(vv.offsetTop);
      let bottom = Math.round(vv.offsetTop + vv.height - window.innerHeight);
      // App instalada en el iPhone: sin teclado, la ventana ocupa toda la pantalla. Si quedó más corta, la barra baja lo que falta.
      if (standalone && bottom === 0 && window.innerHeight < screen.height && Math.abs(window.innerWidth - screen.width) < 2) {
        const gap = screen.height - window.innerHeight;
        if (gap > 80) bottom = gap;
      }
      set(top, bottom);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    const reset = () => {
      if (isField(document.activeElement)) return;
      const x = window.scrollX;
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const y = Math.min(window.scrollY, max);
      window.scrollTo(x, y + 1);
      window.scrollTo(x, y);
      schedule();
    };
    const later = () => {
      timers.forEach(clearTimeout);
      timers = [60, 350, 900].map((ms) => window.setTimeout(reset, ms));
    };
    const onFocusOut = (e: FocusEvent) => {
      if (isField(e.target as Element)) later();
    };
    const onFocusIn = (e: FocusEvent) => {
      if (isField(e.target as Element)) set(0, 0);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") later();
    };
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("visibilitychange", onVisible);
    vv?.addEventListener("resize", schedule);
    vv?.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("pageshow", later);
    schedule();
    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("visibilitychange", onVisible);
      vv?.removeEventListener("resize", schedule);
      vv?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("pageshow", later);
      set(0, 0);
    };
  }, []);
  return null;
}
