import { z } from "@/lib/zod";
import { empty } from "@/lib/shared/athletes";

export * from "@/lib/shared/athletes";

const optText = (max: number) => z.preprocess(empty, z.string().trim().max(max).nullable());
const optNum = (min: number, max: number, msg: string) =>
  z.preprocess(
    (v) => (empty(v) === null ? null : Number(String(v).replace(",", "."))),
    z.number({ message: msg }).min(min, msg).max(max, msg).nullable(),
  );

export const athleteSchema = z.object({
  first_name: z.string().trim().min(1, "Ingresá el nombre").max(80),
  last_name: z.string().trim().max(80).default(""),
  email: z.preprocess(empty, z.string().trim().toLowerCase().email("Email inválido").nullable()),
  phone: optText(40),
  birth_date: z.preprocess(
    empty,
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")
      .refine((d) => new Date(d) <= new Date(), "La fecha no puede ser futura")
      .nullable(),
  ),
  sex: z.preprocess(empty, z.enum(["femenino", "masculino", "otro"]).nullable()),
  height_cm: optNum(50, 250, "Altura entre 50 y 250 cm"),
  weight_kg: optNum(20, 300, "Peso entre 20 y 300 kg"),
  sport_id: z.preprocess(empty, z.string().uuid().nullable()),
  level: z.preprocess(empty, z.enum(["principiante", "intermedio", "avanzado", "elite"]).nullable()),
  goals: optText(2000),
  training_days: z.array(z.enum(["lun", "mar", "mie", "jue", "vie", "sab", "dom"])).default([]),
  sessions_per_week: optNum(0, 14, "Sesiones por semana entre 0 y 14"),
  equipment: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  notes: optText(4000),
});

export type AthleteInput = z.infer<typeof athleteSchema>;

export const injurySchema = z.object({
  body_area: z.string().trim().min(1, "Indicá la zona").max(80),
  description: optText(2000),
  severity: z.enum(["leve", "moderada", "grave"]).default("leve"),
  status: z.enum(["activa", "en_recuperacion", "resuelta"]).default("activa"),
  started_on: z.preprocess(empty, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida").nullable()),
  limitations: optText(2000),
});
