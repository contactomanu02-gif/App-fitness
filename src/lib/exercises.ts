import { z } from "@/lib/zod";
import { CATEGORIES, Category, parseVideoUrl, empty } from "@/lib/shared/exercises";

export * from "@/lib/shared/exercises";

const optText = (max: number) => z.preprocess(empty, z.string().trim().max(max).nullable());

export const exerciseSchema = z.object({
  name: z.string().trim().min(2, "Poné un nombre de al menos 2 letras").max(120),
  category: z.enum(CATEGORIES.map((c) => c.v) as [Category, ...Category[]], { message: "Elegí una categoría" }),
  muscle_groups: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  equipment: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  description: optText(2000),
  instructions: optText(4000),
  coaching_cues: optText(2000),
  video_url: z.preprocess(
    empty,
    z
      .string()
      .trim()
      .refine((v) => parseVideoUrl(v) !== null, "Pegá un enlace de YouTube o Vimeo válido")
      .transform((v) => parseVideoUrl(v)!.watchUrl)
      .nullable(),
  ),
  unilateral: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
});
