import type { ID } from "./profile";

/**
 * `unverified` means the requirement cannot be checked against a career
 * profile (work authorization, clearance, availability, relocation, …). It is
 * deliberately distinct from `missing`, which means the profile was checked and
 * contains no supporting evidence.
 */
export type MatchStrength = "strong" | "partial" | "missing" | "unverified";

export interface MatchItem {
  label: string;
  detail: string;
  strength: MatchStrength;
  /** Profile item ids that support the match, when relevant. */
  evidenceIds?: ID[];
}

export interface JobAnalysis {
  jobTitle: string;
  company: string;
  seniority: string;
  employmentType: string;
  location: string;
  requiredYears: number | null;
  requiredSkills: string[];
  preferredSkills: string[];
  education: string[];
  responsibilities: string[];
  technicalRequirements: string[];
  keywords: string[];
  languageRequirements: string[];
  summary: string;
}

export interface MatchAnalysis {
  score: number;
  summary: string;
  /** Confirmed and partial matches. Inspect `strength` to tell them apart. */
  strengths: MatchItem[];
  missing: MatchItem[];
  /** Requirements that a profile cannot prove or disprove. */
  unverified: MatchItem[];
  relevantExperienceIds: ID[];
  relevantProjectIds: ID[];
  relevantSkills: string[];
  recommendations: string[];
  weaknesses: string[];
}

/**
 * Describes where an analysis actually came from. `providerName`/`model` are
 * only present for AI results and are taken from the real response, never from
 * a UI selection. `requests` counts outbound stage calls, so the UI can prove
 * that AI mode really contacted a provider.
 */
export interface AnalysisProvenance {
  providerName: string;
  model: string;
  requests: number;
  /** True when the fallback chain used more than one provider. */
  fallbackUsed?: boolean;
  /** AI extraction always succeeds for an AI result; matching may degrade. */
  matchSource?: "ai" | "deterministic";
}

export interface JobAnalysisResult {
  analysis: JobAnalysis;
  match: MatchAnalysis;
  engine: "ai" | "local";
  analyzedAt: string;
  provenance?: AnalysisProvenance;
}

export interface ImportedCvDraft {
  rawText: string;
  fileName: string;
  fileType: "pdf" | "docx" | "txt";
  /** Merge proposal produced by AI or the local heuristic parser. */
  proposal: {
    personal: Partial<import("./profile").PersonalInfo>;
    experiences: Array<Partial<import("./profile").Experience>>;
    education: Array<Partial<import("./profile").Education>>;
    certifications: Array<Partial<import("./profile").Certification>>;
    skills: Array<Partial<import("./profile").Skill>>;
    projects: Array<Partial<import("./profile").Project>>;
    languages: Array<Partial<import("./profile").Language>>;
    /**
     * Lines that could not be confidently mapped to a profile section
     * (missing-information reminders, AI instructions, interests, or unknown
     * sections). Preserved for manual review and never silently discarded.
     */
    unclassified: string[];
  };
  engine: "ai" | "local";
  notes: string[];
}
