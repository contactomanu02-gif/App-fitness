// Parte de "calendar" que se puede usar en el navegador: sin zod, para que la app pese menos en el celular.
// Las validaciones de formularios (zod) quedan en src/lib/calendar.ts, que además re-exporta todo esto.

export const EVENT_KINDS = [
  { v: "torneo", label: "Torneo" },
  { v: "viaje", label: "Viaje" },
  { v: "descanso", label: "Descanso" },
  { v: "otro", label: "Otro" },
] as const;

export const SCHEDULE_STATUS = [
  { v: "planned", label: "Pendiente" },
  { v: "done", label: "Completada" },
  { v: "partial", label: "Hecha en parte" },
  { v: "skipped", label: "No realizada" },
] as const;
