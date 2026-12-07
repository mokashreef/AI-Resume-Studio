import { describe, expect, it, vi } from "vitest";
import { AIServiceError } from "@/types/ai";
import { runAIAnalysis, withStageRetry, type AnalysisStageCall } from "./pipeline";
import { testProfile } from "./testProfile";

const core = JSON.stringify({
  jobTitle: "Operations Manager",
  company: "Acme",
  seniority: "Senior",
  employmentType: "Full-time",
  location: "Dubai",
  requiredYears: 5,
  summary: "Lead operations.",
  responsibilities: ["Lead warehouse operations"],
  education: ["Bachelor's degree"],
  languageRequirements: ["English"],
});

const qualifications = JSON.stringify({
  requiredSkills: ["SQL", "Kubernetes"],
  preferredSkills: ["Python"],
  technicalRequirements: [],
});

const keywords = JSON.stringify({ keywords: ["SQL", "Kubernetes", "logistics"] });

const match = JSON.stringify({
  matches: [
    { index: 0, strength: "confirmed", evidence: [{ id: "skill_sql", quote: "SQL" }] },
    { index: 1, strength: "missing", evidence: [] },
    { index: 2, strength: "missing", evidence: [] },
  ],
});

function runnerFor(overrides: Partial<Record<AnalysisStageCall["stage"], string | Error>> = {}) {
  const calls: AnalysisStageCall[] = [];
  const runner = async (call: AnalysisStageCall) => {
    calls.push(call);
    const override = overrides[call.stage];
    if (override instanceof Error) throw override;
    if (typeof override === "string") return override;
    if (call.stage === "core") return core;
    if (call.stage === "qualifications") return qualifications;
    if (call.stage === "keywords") return keywords;
    return match;
  };
  return { calls, runner };
}

const input = () => ({
  profile: testProfile(),
  jobDescription: "We need a senior operations manager with SQL.",
  language: "en" as const,
});

describe("multi-stage AI job analysis", () => {
  it("runs four small requests and merges them deterministically", async () => {
    const { calls, runner } = runnerFor();
    const result = await runAIAnalysis(input(), runner);

    expect(calls.map((call) => call.stage)).toEqual(["core", "qualifications", "keywords", "match"]);
    expect(calls.every((call) => call.maxTokens > 0 && call.maxTokens <= 1100)).toBe(true);
    expect(calls.every((call) => call.compact === false)).toBe(true);
    expect(result.engine).toBe("ai");
    expect(result.analysis.requiredSkills).toEqual(["SQL", "Kubernetes"]);
    expect(result.match.strengths.find((item) => item.label === "SQL")?.strength).toBe("strong");
    expect(result.match.missing.some((item) => item.label === "Kubernetes")).toBe(true);
  });

  it("retries a truncated extraction stage with a compact prompt", async () => {
    let coreCalls = 0;
    const compacts: boolean[] = [];
    const { calls, runner } = runnerFor();
    const retrying = async (call: AnalysisStageCall) => {
      if (call.stage === "core") {
        coreCalls += 1;
        compacts.push(call.compact);
        if (coreCalls === 1) throw new AIServiceError("token-limit", "finish_reason=length");
      }
      return runner(call);
    };

    const result = await runAIAnalysis(input(), retrying);
    expect(coreCalls).toBe(2);
    expect(compacts).toEqual([false, true]);
    expect(calls).toHaveLength(4);
    expect(result.analysis.jobTitle).toBe("Operations Manager");
  });

  it("rejects a response with no usable analysis instead of saving it", async () => {
    const { calls, runner } = runnerFor({
      core: "{}",
      qualifications: "{}",
      keywords: "{}",
    });
    await expect(runAIAnalysis(input(), runner)).rejects.toMatchObject({
      code: "incomplete-analysis",
    });
    expect(calls.map((call) => call.stage)).toEqual(["core", "qualifications", "keywords"]);
  });

  it("wraps an exhaustively truncated stage in a clear error", async () => {
    const { calls, runner } = runnerFor({
      core: new AIServiceError("token-limit", "finish_reason=length"),
    });
    await expect(runAIAnalysis(input(), runner)).rejects.toMatchObject({
      code: "incomplete-analysis",
    });
    expect(calls).toHaveLength(2);
  });

  it("keeps the complete deterministic match when the match request fails", async () => {
    let matchCalls = 0;
    const { runner } = runnerFor();
    const failingMatch = async (call: AnalysisStageCall) => {
      if (call.stage === "match") {
        matchCalls += 1;
        throw new AIServiceError("token-limit", "truncated");
      }
      return runner(call);
    };
    const result = await runAIAnalysis(input(), failingMatch);
    expect(matchCalls).toBe(2);
    expect(result.match.strengths.some((item) => item.label === "SQL")).toBe(true);
    expect(result.match.missing.some((item) => item.label === "Kubernetes")).toBe(true);
  });

  it("chunks a large requirement list into independent match requests", async () => {
    const many = JSON.stringify({
      requiredSkills: Array.from({ length: 20 }, (_, index) => `Skill ${index}`),
      preferredSkills: [],
      technicalRequirements: [],
    });
    const calls: AnalysisStageCall[] = [];
    const runner = async (call: AnalysisStageCall) => {
      calls.push(call);
      if (call.stage === "core") return core;
      if (call.stage === "qualifications") return many;
      if (call.stage === "keywords") return keywords;
      return JSON.stringify({ matches: [] });
    };
    await runAIAnalysis(input(), runner);
    expect(calls.filter((call) => call.stage === "match")).toHaveLength(2);
  });

  it("propagates provider authentication failures without retrying", async () => {
    const { calls, runner } = runnerFor({
      core: new AIServiceError("unauthorized", "bad key"),
    });
    await expect(runAIAnalysis(input(), runner)).rejects.toMatchObject({ code: "unauthorized" });
    expect(calls).toHaveLength(1);
  });

  it("waits for a provider rate-limit delay and retries once", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const promise = withStageRetry({
        run: async () => {
          calls += 1;
          if (calls === 1) {
            throw new AIServiceError("rate-limit", "FREE_LIMIT", {
              details: "Free limit reached. Retry after 1s.",
            });
          }
          return '{"ok":true}';
        },
        parse: (raw) => JSON.parse(raw) as { ok: boolean },
      });
      await vi.advanceTimersByTimeAsync(2100);
      await expect(promise).resolves.toEqual({ ok: true });
      expect(calls).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
