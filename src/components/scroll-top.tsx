"use client";
import { useEffect } from "react";
import { scrollToTop } from "@/components/shell/scroll-area";

/** Lleva la pantalla arriba de todo al aparecer (el mensaje de «¡Listo!» al volver de cerrar la sesión). */
export function ScrollTop() {
  useEffect(() => {
    scrollToTop();
  }, []);
  return null;
}
