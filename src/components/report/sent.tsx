"use client";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/card";

const key = (athleteId: string, month: string) => `informe-listo:${athleteId}:${month}`;

/** Se anota en este navegador que el entrenador ya compartió o bajó la imagen de ese alumno. */
export function markSent(athleteId: string, month: string) {
  try {
    localStorage.setItem(key(athleteId, month), "1");
  } catch {}
}

export function SentBadge({ athleteId, month }: { athleteId: string; month: string }) {
  const [sent, setSent] = useState(false);
  useEffect(() => {
    try {
      setSent(localStorage.getItem(key(athleteId, month)) === "1");
    } catch {}
  }, [athleteId, month]);
  return sent ? <Badge tone="success">Listo</Badge> : null;
}
