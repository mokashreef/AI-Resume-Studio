import type { JobAnalysisResult } from "@/types/analysis";
import type { Profile } from "@/types/profile";
import type { ResumeLanguage } from "@/types/resume";
import { AIServiceError } from "@/types/ai";
import {
  buildJobCorePrompt,
  buildJobKeywordsPrompt,
  buildJobMatchPrompt,
  buildJobQualificationsPrompt,
} from "@/lib/ai/prompts";
import {
  ANALYSIS_BUDGETS,
  parseCore,
  parseKeywords,
  parseMatches,
  parseQualifications,
  type ExtractionStage,
} from "./stages";
import {
  buildMatchRequirements,
  mergeJobAnalysis,
  planRequirementChunks,
  validateJobAnalysis,
} from "./merge";
import { computeMatch, type AIMatch } from "./match";

/** Keep every stage prompt small enough for free tiers with modest contexts. */
export const MAX_JOB_DESCRIPTION_CHARS = 16_000;

export type AnalysisStage = ExtractionStage | "match";

export interface AnalysisStageCall {
  stage: AnalysisStage;
  system: string;
  user: string;
  maxTokens: number;
  /** True on the retry after a truncated or malformed response. */
  compact: boolean;
}

export type AnalysisStageRunner = (call: AnalysisStageCall) => Promise<string>;

const RETRYABLE_STAGE_ERRORS = new Set(["token-limit", "invalid-response"]);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Free tiers sometimes allow only one request per minute. Read the provider's
 * explicit retry-after value when present and wait once; never loop forever.
 */
function rateLimitDelayMs(error: AIServiceError): number {
  const text = `${error.message} ${error.details ?? ""}`;
  const match = /retry after\s+(\d+)\s*(?:s|seconds?)?/i.exec(text);
  const seconds = match ? Number(match[1]) : 45;
  return Math.min(Math.max(seconds, 1) + 1, 90) * 1000;
}

/**
 * Retry a structured stage once with a terser prompt. Only truncation and bad
 * JSON are retried; auth/rate-limit/network errors propagate immediately so the
 * user sees the real cause.
 */
export async function withStageRetry<T>(options: {
  run: (compact: boolean) => Promise<string>;
  parse: (raw: string) => T;
  maxAttempts?: number;
}): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 2;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return options.parse(await options.run(attempt > 0));
    } catch (error) {
      lastError = error;
      const rateLimited = error instanceof AIServiceError && error.code === "rate-limit";
      const retryable =
        error instanceof AIServiceError &&
        (RETRYABLE_STAGE_ERRORS.has(error.code) || rateLimited);
      if (!retryable || attempt === maxAttempts - 1) throw error;
      if (rateLimited) await sleep(rateLimitDelayMs(error));
    }
  }
  throw lastError instanceof Error ? lastError : new AIServiceError("unknown", "The analysis stage failed.");
}

async function runExtractionStage<T>(
  runner: AnalysisStageRunner,
  stage: ExtractionStage,
  build: (compact: boolean) => { system: string; user: string },
  parse: (raw: string) => T,
): Promise<T> {
  try {
    return await withStageRetry({
      run: (compact) => {
        const prompt = build(compact);
        return runner({
          stage,
          system: prompt.system,
          user: prompt.user,
          maxTokens: ANALYSIS_BUDGETS[stage],
          compact,
        });
      },
      parse,
    });
  } catch (error) {
    if (error instanceof AIServiceError && RETRYABLE_STAGE_ERRORS.has(error.code)) {
      throw new AIServiceError(
        "incomplete-analysis",
        "The provider returned an incomplete analysis. Try a shorter job description or a model with a larger output limit.",
        { details: error.message },
      );
    }
    throw error;
  }
}

/**
 * Run the multi-stage analysis:
 *   1. role facts + responsibilities
 *   2. required/preferred qualifications
 *   3. ATS keywords
 *   4. requirement-to-profile matching (chunked when necessary)
 *
 * Extraction must succeed. Match-stage failure degrades to the deterministic
 * matcher, which is complete and never invents evidence.
 */
export async function runAIAnalysis(
  input: { profile: Profile; jobDescription: string; language: ResumeLanguage },
  runner: AnalysisStageRunner,
): Promise<JobAnalysisResult> {
  const jobDescription = input.jobDescription.slice(0, MAX_JOB_DESCRIPTION_CHARS);

  const core = await runExtractionStage(
    runner,
    "core",
    (compact) => buildJobCorePrompt(jobDescription, input.language, compact),
    parseCore,
  );
  const qualifications = await runExtractionStage(
    runner,
    "qualifications",
    (compact) => buildJobQualificationsPrompt(jobDescription, input.language, compact),
    parseQualifications,
  );
  const keywords = await runExtractionStage(
    runner,
    "keywords",
    (compact) => buildJobKeywordsPrompt(jobDescription, input.language, compact),
    parseKeywords,
  );

  const analysis = mergeJobAnalysis(core, qualifications, keywords);
  validateJobAnalysis(analysis);

  const requirements = buildMatchRequirements(analysis);
  const aiMatches: AIMatch[] = [];
  for (const chunk of planRequirementChunks(requirements, 16)) {
    try {
      const parsed = await withStageRetry({
        run: (compact) =>
          runner({
            stage: "match",
            ...buildJobMatchPrompt(input.profile, chunk, input.language, compact),
            maxTokens: ANALYSIS_BUDGETS.match,
            compact,
          }),
        parse: parseMatches,
      });
      for (const match of parsed.matches) {
        const index = Number(match.index);
        if (!Number.isInteger(index) || !chunk.some((requirement) => requirement.index === index)) continue;
        aiMatches.push({
          index,
          strength: match.strength,
          evidence: match.evidence
            .filter((item): item is { id: string; quote: string } => Boolean(item.id?.trim() && item.quote?.trim()))
            .map((item) => ({ id: item.id, quote: item.quote })),
          reason: match.reason,
        });
      }
    } catch {
      // Matching is deterministic and complete on its own; a failed match
      // request must not discard a valid extraction.
    }
  }

  return {
    engine: "ai",
    analyzedAt: new Date().toISOString(),
    analysis,
    match: computeMatch(input.profile, analysis, {
      language: input.language,
      aiMatches,
    }),
  };
}
