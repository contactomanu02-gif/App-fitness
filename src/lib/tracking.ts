import { z } from "@/lib/zod";

export * from "@/lib/shared/tracking";

const optInt = (min: number, max: number, msg: string) =>
  z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), z.number({ error: msg }).int(msg).min(min, msg).max(max, msg).nullable());

export const finishSchema = z
  .object({
    status: z.enum(["done", "partial", "skipped"], { error: "Contanos cómo te fue" }),
    duration: optInt(1, 600, "La duración va de 1 a 600 minutos"),
    rpe: optInt(1, 10, "Elegí el esfuerzo de 1 a 10"),
    comment: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().max(1000)),
    pain: z.preprocess((v) => v === "si" || v === "on" || v === true, z.boolean()),
    pain_area: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(80).nullable()),
    pain_level: optInt(1, 10, "La intensidad del dolor va de 1 a 10"),
  })
  .superRefine((f, ctx) => {
    if (f.status !== "skipped" && f.rpe === null) ctx.addIssue({ code: "custom", message: "Elegí qué tan difícil fue (1 a 10)", path: ["rpe"] });
    if (f.status === "skipped" && !f.comment) ctx.addIssue({ code: "custom", message: "Contale a tu entrenador por qué no la hiciste", path: ["comment"] });
    if (f.pain && !f.pain_area) ctx.addIssue({ code: "custom", message: "Indicá dónde te dolió", path: ["pain_area"] });
    if (f.pain && f.pain_level === null) ctx.addIssue({ code: "custom", message: "Indicá qué tan fuerte fue el dolor", path: ["pain_level"] });
  });
