import { z } from "@/lib/zod";

export * from "@/lib/shared/programs";

const optText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v ?? null), z.string().max(max).nullable());

export const programSchema = z.object({
  name: z.string().trim().min(1, "Poné un nombre").max(120),
  goal: optText(300),
  description: optText(2000),
});

export const blockSchema = z.object({
  name: z.string().trim().min(1, "Poné un nombre al bloque").max(80),
  goal: optText(300),
  weeks: z.coerce.number().int().min(1, "Mínimo 1 semana").max(16, "Máximo 16 semanas por bloque"),
});

const optInt = (min: number, max: number, msg: string) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
    z.number({ error: msg }).int(msg).min(min, msg).max(max, msg).nullable(),
  );

export const workoutItemSchema = z.object({
  exercise_id: z.uuid(),
  group_label: z.string().regex(/^[A-Z]$/).nullable(),
  sets: optInt(1, 50, "Las series van de 1 a 50"),
  reps: optText(30),
  load: optText(40),
  rest_sec: optInt(0, 1800, "El descanso va de 0 a 1800 segundos"),
  tempo: optText(20),
  rpe: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : Number(String(v).replace(",", "."))),
    z.number({ error: "El RPE va de 1 a 10" }).min(1, "El RPE va de 1 a 10").max(10, "El RPE va de 1 a 10").nullable(),
  ),
  notes: optText(1000),
});

export const workoutSchema = z.object({
  name: z.string().trim().min(1, "Poné un nombre a la sesión").max(120),
  goal: optText(300),
  est_duration_min: optInt(1, 600, "La duración va de 1 a 600 minutos"),
  intensity_pct: optInt(1, 150, "La intensidad va de 1 a 150 %").optional(),
  focus: z.array(z.string()).max(10),
  notes: optText(2000),
  items: z.array(workoutItemSchema).max(80, "Máximo 80 ejercicios por sesión"),
});

export type WorkoutInput = z.input<typeof workoutSchema>;
export type WorkoutItemInput = z.input<typeof workoutItemSchema>;
