import { z } from "@/lib/zod";
import { CHALLENGE_ICONS, parseSteps } from "@/lib/shared/challenges";

export * from "@/lib/shared/challenges";

export const challengeSchema = z.object({
  title: z.string().trim().min(1, "Poné un nombre").max(80),
  description: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(300, "Máximo 300 caracteres").nullable()),
  icon: z.enum(CHALLENGE_ICONS).catch("run"),
  points: z.coerce.number({ error: "Puntos de 10 a 1000" }).int().min(10, "Puntos de 10 a 1000").max(1000, "Puntos de 10 a 1000"),
  steps: z
    .string()
    .transform(parseSteps)
    .pipe(
      z
        .array(z.object({ text: z.string().min(1).max(120, "Cada etapa: máximo 120 caracteres"), times: z.number().int().min(1, "Mínimo 1 vez").max(31, "Máximo 31 veces por etapa") }))
        .min(1, "Agregá al menos una etapa")
        .max(8, "Máximo 8 etapas"),
    ),
});
