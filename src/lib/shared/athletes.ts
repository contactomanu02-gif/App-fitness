// Parte de "athletes" que se puede usar en el navegador: sin zod, para que la app pese menos en el celular.
// Las validaciones de formularios (zod) quedan en src/lib/athletes.ts, que además re-exporta todo esto.

export const DAYS = [
  { v: "lun", label: "Lun" },
  { v: "mar", label: "Mar" },
  { v: "mie", label: "Mié" },
  { v: "jue", label: "Jue" },
  { v: "vie", label: "Vie" },
  { v: "sab", label: "Sáb" },
  { v: "dom", label: "Dom" },
] as const;

export const LEVELS = [
  { v: "principiante", label: "Principiante" },
  { v: "intermedio", label: "Intermedio" },
  { v: "avanzado", label: "Avanzado" },
  { v: "elite", label: "Élite" },
] as const;

export const EQUIPMENT = [
  "Mancuernas",
  "Barra y discos",
  "Kettlebells",
  "Bandas elásticas",
  "Banco",
  "Rack",
  "Poleas",
  "Pelota medicinal",
  "Suspensión (TRX)",
  "Cajón pliométrico",
  "Máquinas de gimnasio",
  "Palo de golf",
  "Solo peso corporal",
] as const;

export const SEVERITIES = [
  { v: "leve", label: "Leve" },
  { v: "moderada", label: "Moderada" },
  { v: "grave", label: "Grave" },
] as const;

export const INJURY_STATUS = [
  { v: "activa", label: "Activa" },
  { v: "en_recuperacion", label: "En recuperación" },
  { v: "resuelta", label: "Resuelta" },
] as const;

export const labelOf = <T extends readonly { v: string; label: string }[]>(list: T, v: string | null | undefined) =>
  list.find((x) => x.v === v)?.label ?? "";

export const empty = (v: unknown) => (v === undefined || (typeof v === "string" && v.trim() === "") ? null : v);

/** Convierte el FormData del formulario de alumno en un objeto listo para validar. */
export function athleteFormToObject(form: FormData) {
  const extra = String(form.get("equipment_other") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    first_name: form.get("first_name"),
    last_name: form.get("last_name") ?? "",
    email: form.get("email"),
    phone: form.get("phone"),
    birth_date: form.get("birth_date"),
    sex: form.get("sex"),
    height_cm: form.get("height_cm"),
    weight_kg: form.get("weight_kg"),
    sport_id: form.get("sport_id"),
    level: form.get("level"),
    goals: form.get("goals"),
    training_days: form.getAll("training_days"),
    sessions_per_week: form.get("sessions_per_week"),
    equipment: [...new Set([...form.getAll("equipment").map(String), ...extra])],
    notes: form.get("notes"),
  };
}

export type SportField = {
  key: string;
  label: string;
  field_type: string;
  unit: string | null;
  options: unknown;
  sort_order: number;
};

/** Lee y valida los campos específicos del deporte (prefijo sf_). */
export function sportValuesFromForm(form: FormData, fields: SportField[]) {
  const values: Record<string, string | number> = {};
  const errors: string[] = [];
  for (const f of fields) {
    const raw = String(form.get(`sf_${f.key}`) ?? "").trim();
    if (!raw) continue;
    if (f.field_type === "number") {
      const n = Number(raw.replace(",", "."));
      if (Number.isNaN(n)) errors.push(`${f.label}: tiene que ser un número`);
      else values[f.key] = n;
    } else if (f.field_type === "select") {
      const opts = Array.isArray(f.options) ? (f.options as string[]) : [];
      if (!opts.includes(raw)) errors.push(`${f.label}: opción inválida`);
      else values[f.key] = raw;
    } else {
      values[f.key] = raw.slice(0, 2000);
    }
  }
  return { values, errors };
}

/** Golf primero, después alfabético, y al final "Otro deporte" y "Preparación física general". */
export function sortSports<T extends { slug: string; name: string }>(sports: T[]): T[] {
  const rank = (s: T) => (s.slug === "golf" ? 0 : s.slug === "otro" ? 2 : s.slug === "general" ? 3 : 1);
  return [...sports].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "es"));
}
