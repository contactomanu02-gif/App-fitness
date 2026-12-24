"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * Zona que se desplaza en el celular. La página en sí NO se desplaza: el encabezado y la barra de
 * abajo son filas quietas y solo se mueve lo del medio (estilos .shell y .shell-scroll en globals.css).
 *
 * Por qué: el iPhone (iOS 26 en adelante, WebKit 297779) a veces pierde la cuenta de dónde está la
 * ventana y corre todo lo «fixed» y «sticky» de una página que se desplaza: la barra quedaba a mitad
 * de pantalla. Con la página quieta no hay nada que se pueda correr sobre el contenido.
 *
 * En compu (md en adelante) y al imprimir es un bloque común y se desplaza la página, como siempre.
 *
 * El navegador solo recuerda la posición de la página entera; acá se hace a mano: pantalla nueva
 * arranca arriba, «atrás» y recargar vuelven a donde se estaba, y un enlace con #ancla se respeta.
 */
const KEY = "fa-scroll";
const saved = new Map<string, number>();
let poppedTo: string | null = null;
let firstMount = true;

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    poppedTo = window.location.pathname;
  });
  window.addEventListener("pagehide", () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify([...saved]));
    } catch {}
  });
}

function comesFromReload() {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (nav?.type !== "reload" && nav?.type !== "back_forward") return false;
  try {
    for (const [k, v] of JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as [string, number][]) saved.set(k, v);
  } catch {}
  return true;
}

/** Sube al principio, tanto si se desplaza la zona del medio (celular) como la página (compu). */
export function scrollToTop(behavior: ScrollBehavior = "auto") {
  document.querySelector(".shell-scroll")?.scrollTo({ top: 0, behavior });
  window.scrollTo({ top: 0, behavior });
}

export function ScrollArea({ className, children }: { className?: string; children: ReactNode }) {
  const path = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (last.current !== path) {
      const back = poppedTo === path || (firstMount && comesFromReload());
      firstMount = false;
      poppedTo = null;
      last.current = path;
      if (back) el.scrollTop = saved.get(path) ?? 0;
      else if (!window.location.hash) el.scrollTop = 0;
    }
    const save = () => saved.set(path, el.scrollTop);
    el.addEventListener("scroll", save, { passive: true });
    return () => el.removeEventListener("scroll", save);
  }, [path]);

  return (
    <div ref={ref} className={cn("shell-scroll", className)}>
      {children}
    </div>
  );
}
