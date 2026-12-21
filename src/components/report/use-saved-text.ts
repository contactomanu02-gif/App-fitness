"use client";
import { useCallback, useEffect, useState } from "react";

/** Texto que el entrenador puede cambiar: arranca con el sugerido y se recuerda en este navegador. */
export function useSavedText(storageKey: string, suggested: string) {
  const [text, setText] = useState(suggested);
  useEffect(() => {
    try {
      setText(localStorage.getItem(storageKey) ?? suggested);
    } catch {
      setText(suggested);
    }
  }, [storageKey, suggested]);
  const save = useCallback(
    // null = olvidar lo escrito y volver al sugerido
    (v: string | null) => {
      setText(v ?? suggested);
      try {
        if (v === null) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, v);
      } catch {}
    },
    [storageKey, suggested],
  );
  return [text, save] as const;
}
