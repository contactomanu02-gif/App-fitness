"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Plegable de «mis pesos del mes» en Progreso. Abierto al llegar si falta cargarlos
 * (o con #pesos desde el inicio) y no se cierra solo al guardar, así se ve el «¡Guardado!».
 */
export function LiftsFold({ initiallyOpen, summary, children }: { initiallyOpen: boolean; summary: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(initiallyOpen);
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (location.hash === "#pesos") {
      setOpen(true);
      ref.current?.scrollIntoView({ block: "start" });
    }
  }, []);
  return (
    <details ref={ref} id="pesos" className="scroll-mt-20 rounded-xl border border-border p-3" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-semibold text-accent">{summary}</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
