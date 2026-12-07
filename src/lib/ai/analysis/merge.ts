import type { JobAnalysis } from "@/types/analysis";
import { AIServiceError } from "@/types/ai";
import type { MatchRequirement } from "@/lib/ai/prompts";
import { normalize } from "@/lib/local/text";
import type { JobCoreStage, JobKeywordsStage, JobQualificationsStage } from "./stages";

export function uniqueStrings(values: string[], limit = Number.POSITIVE_INFINITY): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    const key = normalize(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= limit) break;
  }
  return result;
}

function parseYears(value: number | string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const years = typeof value === "number" ? value : Number.parseFloat(value);
  if (!Number.isFinite(years) || years <= 0 || years > 60) return null;
  return years;
}

/** Deterministically merge the three extraction stages into one analysis. */
export function mergeJobAnalysis(
  core: JobCoreStage,
  qualifications: JobQualificationsStage,
  keywords: JobKeywordsStage,
): JobAnalysis {
  const requiredSkills = uniqueStrings(qualifications.requiredSkills, 24);
  const requiredKeys = new Set(requiredSkills.map((item) => normalize(item)));
  const technicalRequirements = uniqueStrings(
    qualifications.technicalRequirements,
    20,
  ).filter((item) => !requiredKeys.has(normalize(item)));
  const rawEducation = uniqueStrings(core.education, 8);
  // Certifications are sometimes returned in the education stage. Keep them
  // separate so the UI does not show "PMP" as an education requirement.
  const educationCertifications = rawEducation.filter((item) =>
    /\b(certification|certificate|certified|pmp|six sigma|scrum|aws certified)\b/i.test(item),
  );
  const education = rawEducation.filter(
    (item) => !/\b(certification|certificate|certified|pmp|six sigma|scrum|aws certified)\b/i.test(item),
  );
  const rawPreferred = uniqueStrings(qualifications.preferredSkills, 16);
  const cleanEducationLabel = (value: string) =>
    value
      .replace(/\s*\((?:preferred|required|nice to have|plus)\)\s*/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  const educationExtras = educationCertifications
    .map(cleanEducationLabel)
    .filter((item) => {
      const normalized = normalize(item);
      if (!normalized) return false;
      const parts = normalized
        .split(/\s+(?:or|and)\s+/)
        .map((part) => part.trim())
        .filter(Boolean);
      if (
        parts.length > 1 &&
        parts.every((part) =>
          rawPreferred.some((existing) => normalize(existing).includes(part) || part.includes(normalize(existing))),
        )
      ) {
        return false;
      }
      return !rawPreferred.some((existing) => normalize(existing) === normalized);
    });
  const preferredSkills = uniqueStrings([...rawPreferred, ...educationExtras], 16).filter(
    (item) => !requiredKeys.has(normalize(item)),
  );

  const responsibilities = uniqueStrings(core.responsibilities, 12);
  const languageRequirements = uniqueStrings(core.languageRequirements, 8);

  const jobTitle = (core.jobTitle ?? "").trim();
  const company = (core.company ?? "").trim();
  const summary =
    (core.summary ?? "").trim() ||
    [jobTitle, company ? `at ${company}` : ""].filter(Boolean).join(" ").trim();

  return {
    jobTitle,
    company,
    seniority: (core.seniority ?? "").trim(),
    employmentType: (core.employmentType ?? "").trim(),
    location: (core.location ?? "").trim(),
    requiredYears: parseYears(core.requiredYears),
    requiredSkills,
    preferredSkills,
    education,
    responsibilities,
    technicalRequirements,
    keywords: uniqueStrings(
      [...keywords.keywords, ...technicalRequirements, ...requiredSkills, ...preferredSkills],
      30,
    ),
    languageRequirements,
    summary,
  };
}

/**
 * Reject an analysis that is structurally valid JSON but not usable as a job
 * analysis. This is the final guard against a provider returning `{}` after a
 * truncated generation.
 */
export function validateJobAnalysis(analysis: JobAnalysis): void {
  const signals =
    analysis.requiredSkills.length +
    analysis.preferredSkills.length +
    analysis.technicalRequirements.length +
    analysis.responsibilities.length;

  if (!analysis.jobTitle.trim() && !analysis.summary.trim()) {
    throw new AIServiceError("incomplete-analysis", "The provider returned an incomplete analysis.", {
      details: "missing-title-and-summary",
    });
  }
  if (signals === 0) {
    throw new AIServiceError("incomplete-analysis", "The provider returned an incomplete analysis.", {
      details: "no-requirements-or-responsibilities",
    });
  }
}

/** Requirements that the match stage should evaluate, in a stable order. */
export function buildMatchRequirements(analysis: JobAnalysis): MatchRequirement[] {
  const required = uniqueStrings([...analysis.requiredSkills, ...analysis.technicalRequirements], 30);
  const requiredKeys = new Set(required.map((item) => normalize(item)));
  const preferred = analysis.preferredSkills.filter((item) => !requiredKeys.has(normalize(item)));
  return [
    ...required.map((label) => ({ kind: "required" as const, label })),
    ...preferred.map((label) => ({ kind: "preferred" as const, label })),
  ].map((item, index) => ({ ...item, index }));
}

/** Split a large match request into small, independently retryable chunks. */
export function planRequirementChunks(
  requirements: MatchRequirement[],
  chunkSize = 16,
): MatchRequirement[][] {
  if (!requirements.length) return [];
  const size = Math.max(1, chunkSize);
  const chunks: MatchRequirement[][] = [];
  for (let index = 0; index < requirements.length; index += size) {
    chunks.push(requirements.slice(index, index + size));
  }
  return chunks;
}
