"use client";
import { useEffect } from "react";

/** Lleva la pantalla arriba de todo al aparecer (el mensaje de «¡Listo!» al volver de cerrar la sesión). */
export function ScrollTop() {
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  return null;
}
