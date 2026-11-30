/**
 * Ida y vuelta con Claude por chat (sin costo de API):
 * - buildExport arma el texto que el entrenador copia y pega en Claude.
 * - parseRoutine lee la rutina que Claude devuelve (un bloque JSON) y la valida.
 * - resolveRoutine cambia los nombres de ejercicios por los de la biblioteca.
 * Nada de esto lo ve el alumno: solo existe en el panel del entrenador.
 */
import { z } from "@/lib/zod";
import { groupLabels } from "@/lib/programs";
import { extractJson, normalize, LibraryExercise } from "@/lib/shared/claude-bridge";

export * from "@/lib/shared/claude-bridge";

// ---------- formato de la rutina ----------

const text = (max: number) =>
  z.preprocess((v) => (v === null || v === undefined ? undefined : typeof v === "number" ? String(v) : v), z.string().trim().max(max).optional());
const int = (min: number, max: number) =>
  z.preprocess((v) => (v === null || v === undefined || v === "" ? undefined : typeof v === "string" ? Number(v.replace(",", ".")) : v), z.number().int().min(min).max(max).optional());

const itemSchema = z.object({
  ejercicio: z.string().trim().min(1).max(120),
  // Número de bloque (1, 2, 3…). Se aceptan también letras por si Claude las usa.
  grupo: z.preprocess(
    (v) => (typeof v === "number" ? String(v) : typeof v === "string" ? v.trim().toUpperCase().replace(/^BLOQUE\s*/, "").slice(0, 3) || undefined : undefined),
    z.string().regex(/^[A-Z0-9]{1,3}$/).optional(),
  ),
  series: int(1, 50),
  reps: text(30),
  carga: text(40),
  descanso_seg: int(0, 1800),
  tempo: text(20),
  rpe: z.preprocess((v) => (v === null || v === undefined || v === "" ? undefined : Number(String(v).replace(",", "."))), z.number().min(1).max(10).optional()),
  notas: text(1000),
});

const sessionFields = {
  nombre: z.string().trim().min(1).max(120),
  objetivo: text(300),
  duracion_min: int(1, 600),
  intensidad: int(1, 150),
  notas: text(2000),
  ejercicios: z.array(itemSchema).min(1, "Hay una sesión sin ejercicios.").max(80),
};

const sessionSchema = z.object({ tipo: z.literal("sesion"), ...sessionFields });
const programSchema = z.object({
  tipo: z.literal("planificacion"),
  nombre: z.string().trim().min(1).max(120),
  objetivo: text(300),
  descripcion: text(2000),
  bloques: z
    .array(
      z.object({
        nombre: z.string().trim().min(1).max(80),
        objetivo: text(300),
        semanas: int(1, 16).pipe(z.number()),
        intensidad_por_semana: z.array(int(1, 150)).max(16).optional(),
        sesiones: z.array(z.object({ ...sessionFields, semana: int(1, 16), dia: int(1, 7).pipe(z.number()) })).min(1).max(60),
      }),
    )
    .min(1)
    .max(12),
});

export const routineSchema = z.discriminatedUnion("tipo", [sessionSchema, programSchema]);
export type Routine = z.infer<typeof routineSchema>;

export function parseRoutine(raw: string): { ok: true; routine: Routine } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = extractJson(raw);
  } catch {
    return { ok: false, error: "No encontré la rutina en el texto. Pegá la respuesta completa de Claude, incluido el bloque que empieza con «{»." };
  }
  if (data && typeof data === "object" && "tipo" in data && typeof (data as { tipo: unknown }).tipo === "string") {
    const t = (data as { tipo: string }).tipo.toLowerCase().replace("sesión", "sesion").replace("planificación", "planificacion");
    (data as { tipo: string }).tipo = t;
  }
  const r = routineSchema.safeParse(data);
  if (!r.success) {
    const i = r.error.issues[0];
    return { ok: false, error: `La rutina tiene un dato que no entiendo (${i.path.join(" › ") || "formato"}: ${i.message}). Pedile a Claude que la corrija.` };
  }
  if (r.data.tipo === "planificacion") {
    for (const b of r.data.bloques)
      for (const s of b.sesiones)
        if (s.semana && s.semana > b.semanas) return { ok: false, error: `En «${b.nombre}» hay una sesión en la semana ${s.semana}, pero el bloque tiene ${b.semanas}.` };
  }
  return { ok: true, routine: r.data };
}

type Item = z.infer<typeof itemSchema>;

function toItems(list: Item[], index: Map<string, string>, missing: Set<string>) {
  // Ejercicios seguidos con el mismo número de bloque van unidos; en la app se muestran como bloque 1, 2, 3…
  const linked = list.map((it, i) => i > 0 && !!it.grupo && it.grupo === list[i - 1].grupo);
  const labels = groupLabels(linked);
  return list.map((it, i) => {
    const id = index.get(normalize(it.ejercicio));
    if (!id) missing.add(it.ejercicio);
    return {
      exercise_id: id ?? "",
      group_label: labels[i] ?? "",
      sets: it.series?.toString() ?? "",
      reps: it.reps ?? "",
      load: it.carga ?? "",
      rest_sec: "",
      tempo: it.tempo ?? "",
      rpe: "",
      notes: it.notas ?? "",
    };
  });
}

/** Arma los datos para import_routine. Los ejercicios propios ganan sobre los del catálogo con el mismo nombre. */
export function resolveRoutine(r: Routine, library: LibraryExercise[]) {
  const index = new Map<string, string>();
  for (const e of library) if (!e.org_id) index.set(normalize(e.name), e.id);
  for (const e of library) if (e.org_id) index.set(normalize(e.name), e.id);
  const missing = new Set<string>();
  let data: Record<string, unknown>;
  let sessions = 0;
  if (r.tipo === "sesion") {
    sessions = 1;
    data = { tipo: "sesion", nombre: r.nombre, objetivo: r.objetivo, duracion_min: r.duracion_min, intensidad: r.intensidad, notas: r.notas, items: toItems(r.ejercicios, index, missing) };
  } else {
    data = {
      tipo: "planificacion",
      nombre: r.nombre,
      objetivo: r.objetivo,
      descripcion: r.descripcion,
      bloques: r.bloques.map((b) => ({
        nombre: b.nombre,
        objetivo: b.objetivo,
        semanas: b.semanas,
        intensidad_por_semana: b.intensidad_por_semana,
        sesiones: b.sesiones.map((s) => {
          sessions += s.semana ? 1 : b.semanas;
          return { semana: s.semana, dia: s.dia, nombre: s.nombre, objetivo: s.objetivo, duracion_min: s.duracion_min, intensidad: s.intensidad, notas: s.notas, items: toItems(s.ejercicios, index, missing) };
        }),
      })),
    };
  }
  return { data, missing: [...missing], sessions };
}
