"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { syncTimezone } from "@/app/app/actions";

/**
 * Le avisa a la app en qué zona horaria está el celular del alumno, para que «hoy» sea su día
 * (un alumno en Guatemala a las 22 h del lunes sigue en lunes). Solo hace algo si cambió.
 */
/** Nombre canónico (el navegador puede llamar «America/Buenos_Aires» a «America/Argentina/Buenos_Aires»). */
function canon(tz: string) {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return tz;
  }
}

export function TimezoneSync({ saved }: { saved: string }) {
  const router = useRouter();
  useEffect(() => {
    let tz = "";
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    } catch {}
    if (!tz || tz === saved || canon(tz) === canon(saved)) return;
    syncTimezone(tz).then((r) => {
      if (r?.changed) router.refresh();
    }).catch(() => {});
  }, [saved, router]);
  return null;
}
