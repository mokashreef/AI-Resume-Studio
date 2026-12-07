import { describe, expect, it } from "vitest";
import { AIServiceError } from "@/types/ai";
import {
  buildMatchRequirements,
  mergeJobAnalysis,
  planRequirementChunks,
  validateJobAnalysis,
} from "./merge";
import { withStageRetry } from "./pipeline";
import type { JobCoreStage, JobKeywordsStage, JobQualificationsStage } from "./stages";

const core: JobCoreStage = {
  jobTitle: " Operations Manager ",
  company: "Acme",
  seniority: "Senior",
  employmentType: "Full-time",
  location: "Dubai",
  requiredYears: "5",
  summary: "Lead operations.",
  responsibilities: ["Lead operations", "Lead operations"],
  education: ["Bachelor's degree"],
  languageRequirements: ["English"],
};

const qualifications: JobQualificationsStage = {
  requiredSkills: ["SQL", "sql", "Kubernetes"],
  preferredSkills: ["SQL", "Python"],
  technicalRequirements: ["SQL", "Docker"],
};

const keywords: JobKeywordsStage = { keywords: ["SQL", "Kubernetes", "SQL", "logistics"] };

describe("deterministic analysis merging", () => {
  it("deduplicates every list and resolves cross-list duplicates", () => {
    const analysis = mergeJobAnalysis(core, qualifications, keywords);
    expect(analysis.requiredSkills).toEqual(["SQL", "Kubernetes"]);
    expect(analysis.technicalRequirements).toEqual(["Docker"]);
    expect(analysis.preferredSkills).toEqual(["Python"]);
    expect(analysis.responsibilities).toEqual(["Lead operations"]);
    expect(analysis.keywords).toEqual(["SQL", "Kubernetes", "logistics", "Docker", "Python"]);
    expect(analysis.requiredYears).toBe(5);
    expect(analysis.jobTitle).toBe("Operations Manager");
  });

  it("rejects structurally valid but unusable analyses", () => {
    const analysis = mergeJobAnalysis(
      {
        jobTitle: "",
        company: "",
        seniority: "",
        employmentType: "",
        location: "",
        requiredYears: null,
        summary: "",
        responsibilities: [],
        education: [],
        languageRequirements: [],
      },
      { requiredSkills: [], preferredSkills: [], technicalRequirements: [] },
      { keywords: [] },
    );
    let error: unknown;
    try {
      validateJobAnalysis(analysis);
    } catch (reason) {
      error = reason;
    }
    expect(error).toBeInstanceOf(AIServiceError);
    expect((error as AIServiceError).code).toBe("incomplete-analysis");
  });

  it("builds a stable requirement index and chunks large requests", () => {
    const analysis = mergeJobAnalysis(core, qualifications, keywords);
    const requirements = buildMatchRequirements(analysis);
    expect(requirements.map((item) => `${item.index}:${item.kind}:${item.label}`)).toEqual([
      "0:required:SQL",
      "1:required:Kubernetes",
      "2:required:Docker",
      "3:preferred:Python",
    ]);
    expect(planRequirementChunks(requirements, 3).map((chunk) => chunk.length)).toEqual([3, 1]);
  });
});

describe("structured stage retry", () => {
  it("retries truncation with a compact prompt", async () => {
    const compacts: boolean[] = [];
    const value = await withStageRetry({
      run: async (compact) => {
        compacts.push(compact);
        if (!compact) throw new AIServiceError("token-limit", "truncated");
        return '{"ok":true}';
      },
      parse: (raw) => JSON.parse(raw) as { ok: boolean },
    });
    expect(value.ok).toBe(true);
    expect(compacts).toEqual([false, true]);
  });

  it("does not retry provider/auth errors", async () => {
    let calls = 0;
    await expect(
      withStageRetry({
        run: async () => {
          calls += 1;
          throw new AIServiceError("unauthorized", "bad key");
        },
        parse: (raw) => raw,
      }),
    ).rejects.toMatchObject({ code: "unauthorized" });
    expect(calls).toBe(1);
  });

  it("gives up after the second malformed response", async () => {
    let calls = 0;
    await expect(
      withStageRetry({
        run: async () => {
          calls += 1;
          return "not json";
        },
        parse: () => {
          throw new AIServiceError("invalid-response", "bad shape");
        },
      }),
    ).rejects.toMatchObject({ code: "invalid-response" });
    expect(calls).toBe(2);
  });
});
