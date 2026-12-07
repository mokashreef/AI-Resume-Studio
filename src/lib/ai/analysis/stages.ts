import { z } from "zod";
import { flexibleString, parseWithSchema, stringArray } from "@/lib/ai/json";

/**
 * Each stage has a deliberately small schema and output budget. A truncated
 * stage is retried with a terser prompt; it is never merged as-is.
 */
export const coreSchema = z.object({
  jobTitle: flexibleString.optional(),
  company: flexibleString.optional(),
  seniority: flexibleString.optional(),
  employmentType: flexibleString.optional(),
  location: flexibleString.optional(),
  requiredYears: z.union([z.number(), z.string(), z.null()]).optional(),
  summary: flexibleString.optional(),
  responsibilities: stringArray,
  education: stringArray,
  languageRequirements: stringArray,
});

export const qualificationsSchema = z.object({
  requiredSkills: stringArray,
  preferredSkills: stringArray,
  technicalRequirements: stringArray,
});

export const keywordsSchema = z.object({
  keywords: stringArray,
});

const rawStrength = z.enum(["confirmed", "partial", "missing", "unverified"]).catch("missing");

export const matchSchema = z.object({
  matches: z
    .array(
      z.object({
        index: z.union([z.number(), z.string()]),
        strength: rawStrength,
        evidence: z
          .array(
            z.object({
              id: flexibleString.optional(),
              quote: flexibleString.optional(),
            }),
          )
          .optional()
          .transform((items) => items ?? []),
        reason: flexibleString.optional(),
      }),
    )
    .optional()
    .transform((items) => items ?? []),
});

export type JobCoreStage = z.infer<typeof coreSchema>;
export type JobQualificationsStage = z.infer<typeof qualificationsSchema>;
export type JobKeywordsStage = z.infer<typeof keywordsSchema>;
export type RawMatchStage = z.infer<typeof matchSchema>;

export type ExtractionStage = "core" | "qualifications" | "keywords";

export const ANALYSIS_BUDGETS = {
  core: 1000,
  qualifications: 1100,
  keywords: 700,
  match: 1100,
} as const;

export function parseCore(raw: string): JobCoreStage {
  return parseWithSchema(coreSchema, raw);
}

export function parseQualifications(raw: string): JobQualificationsStage {
  return parseWithSchema(qualificationsSchema, raw);
}

export function parseKeywords(raw: string): JobKeywordsStage {
  return parseWithSchema(keywordsSchema, raw);
}

export function parseMatches(raw: string): RawMatchStage {
  return parseWithSchema(matchSchema, raw);
}
