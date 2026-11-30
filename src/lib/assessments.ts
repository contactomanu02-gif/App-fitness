import { z } from "@/lib/zod";
import { TEST_CATEGORIES } from "@/lib/shared/assessments";

export * from "@/lib/shared/assessments";

const optText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v ?? null), z.string().max(max).nullable());

const optNum = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(String(v).replace(",", "."))),
  z.number({ error: "Poné un número válido" }).min(-10000).max(10000).nullable(),
);

export const testSchema = z
  .object({
    name: z.string().trim().min(2, "Poné un nombre").max(80),
    category: z.enum(TEST_CATEGORIES.map((c) => c.v) as [string, ...string[]]),
    kind: z.enum(["pass_fail", "number"]),
    unit: optText(12),
    bilateral: z.boolean(),
    higher_is_better: z.boolean(),
    target: optNum,
    instructions: optText(1000),
  })
  .transform((t) => (t.kind === "pass_fail" ? { ...t, unit: null, target: null } : t));
