"use client";
import { useCallback, useEffect, useState } from "react";

const EVENT = "informe-nota";

/**
 * Texto del entrenador para un alumno y un mes. Se recuerda en este navegador y arranca con el sugerido.
 * El mensaje es el mismo en la imagen de WhatsApp y en el PDF: lo que se cambia en uno se ve en el otro.
 */
export function useCoachNote(storageKey: string, suggested: string) {
  const [text, setText] = useState(suggested);
  useEffect(() => {
    const read = () => {
      try {
        setText(localStorage.getItem(storageKey) ?? suggested);
      } catch {
        setText(suggested);
      }
    };
    read();
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<{ key: string; text: string }>).detail;
      if (d.key === storageKey) setText(d.text);
    };
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [storageKey, suggested]);
  const save = useCallback(
    // null = olvidar lo escrito y volver al sugerido
    (v: string | null) => {
      const next = v ?? suggested;
      setText(next);
      try {
        if (v === null) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, v);
      } catch {}
      window.dispatchEvent(new CustomEvent(EVENT, { detail: { key: storageKey, text: next } }));
    },
    [storageKey, suggested],
  );
  return [text, save] as const;
}

/** El mensaje dentro del informe: en pantalla es un campo para escribir; en el PDF sale como texto (nada si quedó vacío). */
export function CoachNote({ storageKey, suggested, signature }: { storageKey: string; suggested: string; signature: string | null }) {
  const [text, save] = useCoachNote(storageKey, suggested);
  return (
    <section className={text.trim() ? "rp-section rp-note" : "rp-section rp-note rp-empty-print"}>
      <h2 className="rp-h2">Mensaje de tu entrenador</h2>
      <textarea
        className="rp-note-input"
        value={text}
        onChange={(e) => save(e.target.value)}
        rows={4}
        maxLength={1200}
        placeholder="Escribí acá un mensaje para el alumno (opcional). Si lo dejás vacío, no sale en el PDF."
        aria-label="Mensaje para el alumno"
      />
      <p className="rp-note-text">{text}</p>
      {signature ? <p className="rp-note-sign">{signature}</p> : null}
    </section>
  );
}
