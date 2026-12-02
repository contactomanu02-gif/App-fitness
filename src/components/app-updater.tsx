"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Versión nueva sin cerrar la app.
 *
 * En el celular (sobre todo en iPhone) la app instalada no se cierra: al volver a ella sigue la
 * versión vieja que estaba abierta. Esto compara la versión de la app abierta con la publicada
 * (public/version.json, un archivo fijo y diminuto) y, si hay una nueva, la aplica:
 *
 * - Al volver a la app (después de usar otra o de bloquear el celular): recarga una vez, en el
 *   momento, SOLO si es seguro: no está en una sesión de entrenamiento, no escribió ni eligió nada
 *   en la pantalla, no tiene un campo abierto ni una ventana encima, y hay conexión.
 * - Si no es seguro, no interrumpe: la versión nueva se aplica en el próximo cambio de pantalla
 *   (el toque en el enlace abre la pantalla ya con la versión nueva).
 *
 * Nunca demora la apertura: la app arranca con lo que tiene y la consulta va por detrás.
 */
const CURRENT = process.env.NEXT_PUBLIC_APP_VERSION ?? "";
// Versión para la que ya se recargó en esta pestaña: si después de recargar sigue llegando la
// vieja (Cloudflare tarda unos segundos en todo el mundo), no se insiste con la misma por 10 minutos.
const TRIED_KEY = "fa-version-aplicada";
const RETRY_AFTER = 10 * 60_000;
const MIN_GAP = 3_000; // evita consultas repetidas (volver a la app avisa dos veces en algunos celulares)
const EVERY = 15 * 60_000; // con la app a la vista, se revisa cada 15 minutos (sin recargar)
// Pantallas que nunca se recargan solas: la sesión de entrenamiento en curso.
const NEVER_IN_PLACE = /^\/app\/sesion(\/|$)/;

function recentlyTried(v: string) {
  try {
    const [tv, at] = (sessionStorage.getItem(TRIED_KEY) ?? "").split("|");
    return tv === v && Date.now() - Number(at) < RETRY_AFTER;
  } catch {
    return false;
  }
}
function markTried(v: string) {
  try {
    sessionStorage.setItem(TRIED_KEY, `${v}|${Date.now()}`);
  } catch {}
}

function isEditable(el: Element | null) {
  if (!el || el === document.body) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") return !["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image"].includes((el as HTMLInputElement).type);
  return (el as HTMLElement).isContentEditable;
}

/**
 * Pantallas que avisan «tenés cambios sin guardar» al salir (por ejemplo el editor de sesiones del
 * entrenador, que también registra cambios hechos sin escribir: mover o quitar ejercicios).
 * Se les pregunta con un aviso de prueba, que no muestra nada en pantalla.
 */
function hasUnsavedChanges() {
  try {
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  } catch {
    return true;
  }
}

export function AppUpdater() {
  const pathname = usePathname();
  // dirty: el usuario escribió o eligió algo en esta pantalla (se limpia al cambiar de pantalla)
  const st = useRef({ dirty: false, pending: null as string | null, last: 0, busy: false });

  useEffect(() => {
    st.current.dirty = false;
  }, [pathname]);

  useEffect(() => {
    if (!CURRENT || process.env.NODE_ENV !== "production") return;
    const s = st.current;

    const markDirty = (e: Event) => {
      if (e.isTrusted) s.dirty = true;
    };

    const safeNow = () =>
      document.visibilityState === "visible" &&
      navigator.onLine !== false &&
      !NEVER_IN_PLACE.test(location.pathname) &&
      !s.dirty &&
      !isEditable(document.activeElement) &&
      !document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]') &&
      !hasUnsavedChanges();

    const reload = (v: string) => {
      markTried(v);
      window.location.reload();
    };

    /** Consulta la versión publicada. `resume`: el usuario acaba de volver a la app. */
    async function check(resume: boolean) {
      if (s.busy || Date.now() - s.last < MIN_GAP) {
        if (resume && s.pending && safeNow()) reload(s.pending);
        return;
      }
      s.busy = true;
      s.last = Date.now();
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const v = String(((await res.json()) as { version?: unknown }).version ?? "");
        if (!v || v === CURRENT || recentlyTried(v)) {
          if (v === CURRENT) s.pending = null; // se volvió a la versión que ya está abierta
          return;
        }
        s.pending = v;
        if (resume && safeNow()) reload(v);
      } catch {
        // sin conexión o respuesta rara: se sigue con la versión actual, sin avisar nada
      } finally {
        s.busy = false;
      }
      // El service worker también se renueva (es un archivo fijo, no gasta cálculo del servidor).
      if (resume) navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
    }

    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt) {
        hiddenAt = 0;
        void check(true);
      }
    };
    // iPhone/Safari a veces devuelve la página guardada en memoria en vez de cargarla de nuevo.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void check(true);
    };

    // Versión nueva pendiente: el próximo toque en un enlace interno abre la pantalla completa
    // (con la versión nueva) en vez del cambio de pantalla rápido de siempre.
    const onClick = (e: MouseEvent) => {
      if (!s.pending || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (navigator.onLine === false) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // mismo lugar (#ancla)
      e.preventDefault();
      markTried(s.pending);
      window.location.assign(url.href);
    };

    document.addEventListener("input", markDirty, true);
    document.addEventListener("change", markDirty, true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("click", onClick, true);
    // Primera revisión cuando la app ya terminó de abrir (no compite con la carga).
    const first = window.setTimeout(() => void check(false), 4000);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void check(false);
    }, EVERY);
    return () => {
      document.removeEventListener("input", markDirty, true);
      document.removeEventListener("change", markDirty, true);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("click", onClick, true);
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
