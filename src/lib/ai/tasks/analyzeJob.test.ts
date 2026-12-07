import { beforeEach, describe, expect, it, vi } from "vitest";
import { AIServiceError, type AIResponse } from "@/types/ai";
import { testProfile } from "@/lib/ai/analysis/testProfile";
import { settingsRepository } from "@/lib/db/repositories/settings";
import { aiProviderRepository } from "@/lib/db/repositories/aiProviders";
import { completeForTask, isAIConfigured } from "@/lib/ai/client";
import { analyzeJob } from "./analyzeJob";

vi.mock("@/lib/ai/client", () => ({
  isAIConfigured: vi.fn(),
  completeForTask: vi.fn(),
}));

vi.mock("@/lib/db/repositories/settings", () => ({
  settingsRepository: { getAI: vi.fn() },
}));

vi.mock("@/lib/db/repositories/aiProviders", () => ({
  aiProviderRepository: { list: vi.fn() },
}));

const cloudProvider = {
  id: "cloud",
  name: "Cloud",
  kind: "openai" as const,
  baseUrl: "https://api.example.com/v1",
  model: "test-model",
  hasKey: true,
  secretRef: "cloud",
  temperature: 0.4,
  maxTokens: 3000,
  isDefault: true,
  createdAt: "",
  updatedAt: "",
};

const localProvider = {
  ...cloudProvider,
  id: "local",
  name: "Local",
  baseUrl: "http://localhost:11434/v1",
  hasKey: false,
};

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

const stageTexts = [core, qualifications, keywords, match];

function settings(overrides: Partial<Awaited<ReturnType<typeof settingsRepository.getAI>>> = {}) {
  return {
    providerId: null,
    taskProviders: {},
    taskModels: {},
    fallbackEnabled: false,
    language: "en" as const,
    defaultTemperature: 0.4,
    defaultMaxTokens: 3000,
    sendProfileDataConsent: true,
    requestTimeoutMs: 90_000,
    ...overrides,
  };
}

function successfulProvider() {
  const calls: Array<{ task: string; request: unknown; options: unknown }> = [];
  let index = 0;
  vi.mocked(completeForTask).mockImplementation(async (task, request, options) => {
    calls.push({ task, request, options });
    const text = stageTexts[index] ?? match;
    index += 1;
    return {
      text,
      usage: { inputTokens: 10, outputTokens: 10 },
      model: "test-model",
      providerName: "TestProvider",
    } satisfies AIResponse;
  });
  return calls;
}

describe("analyzeJob mode and provenance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isAIConfigured).mockResolvedValue(true);
    vi.mocked(settingsRepository.getAI).mockResolvedValue(settings());
    vi.mocked(aiProviderRepository.list).mockResolvedValue([cloudProvider]);
  });

  it("runs the local matcher without any provider request in local mode", async () => {
    const result = await analyzeJob({
      profile: testProfile(),
      jobDescription: "We need a senior operations manager with SQL.",
      language: "en",
      mode: "local",
    });

    expect(result.engine).toBe("local");
    expect(result.provenance).toBeUndefined();
    expect(completeForTask).not.toHaveBeenCalled();
  });

  it("throws instead of silently using local analysis when AI mode is selected without a provider", async () => {
    vi.mocked(isAIConfigured).mockResolvedValue(false);

    await expect(
      analyzeJob({
        profile: testProfile(),
        jobDescription: "We need a senior operations manager.",
        language: "en",
        mode: "ai",
      }),
    ).rejects.toMatchObject({ code: "missing-config" });
    expect(completeForTask).not.toHaveBeenCalled();
  });

  it("enforces data-sharing consent in AI mode", async () => {
    vi.mocked(settingsRepository.getAI).mockResolvedValue(settings({ sendProfileDataConsent: false }));

    await expect(
      analyzeJob({
        profile: testProfile(),
        jobDescription: "We need a senior operations manager.",
        language: "en",
        mode: "ai",
      }),
    ).rejects.toMatchObject({ code: "missing-config" });
    expect(completeForTask).not.toHaveBeenCalled();
  });

  it("allows a local model server without cloud data-sharing consent", async () => {
    vi.mocked(settingsRepository.getAI).mockResolvedValue(settings({ sendProfileDataConsent: false }));
    vi.mocked(aiProviderRepository.list).mockResolvedValue([localProvider]);
    const calls = successfulProvider();

    const result = await analyzeJob({
      profile: testProfile(),
      jobDescription: "We need a senior operations manager with SQL.",
      language: "en",
      mode: "ai",
    });

    expect(result.engine).toBe("ai");
    expect(calls).toHaveLength(4);
  });

  it("uses the actual provider and model and records the real request count", async () => {
    const calls = successfulProvider();
    const result = await analyzeJob({
      profile: testProfile(),
      jobDescription: "We need a senior operations manager with SQL.",
      language: "en",
      mode: "ai",
    });

    expect(result.engine).toBe("ai");
    expect(result.provenance).toEqual({
      providerName: "TestProvider",
      model: "test-model",
      requests: 4,
      fallbackUsed: false,
      matchSource: "ai",
    });
    expect(calls).toHaveLength(4);
    expect(calls.every((call) => call.task === "job-analysis")).toBe(true);
    expect(result.match.strengths.find((item) => item.label === "SQL")?.strength).toBe("strong");
    expect(result.match.missing.some((item) => item.label === "Kubernetes")).toBe(true);
  });

  it("keeps AI provenance when the optional match stage fails", async () => {
    let index = 0;
    vi.mocked(completeForTask).mockImplementation(async () => {
      const text = stageTexts[index] ?? match;
      index += 1;
      if (index > 3) throw new AIServiceError("token-limit", "truncated");
      return {
        text,
        usage: { inputTokens: 10, outputTokens: 10 },
        model: "test-model",
        providerName: "TestProvider",
      } satisfies AIResponse;
    });

    const result = await analyzeJob({
      profile: testProfile(),
      jobDescription: "We need a senior operations manager with SQL.",
      language: "en",
      mode: "ai",
    });

    expect(result.engine).toBe("ai");
    expect(result.provenance?.matchSource).toBe("deterministic");
    expect(result.provenance?.requests).toBe(5);
    expect(result.match.strengths.some((item) => item.label === "SQL")).toBe(true);
  });

  it("propagates provider failures instead of returning local results", async () => {
    vi.mocked(completeForTask).mockRejectedValue(new AIServiceError("unauthorized", "bad key"));

    await expect(
      analyzeJob({
        profile: testProfile(),
        jobDescription: "We need a senior operations manager.",
        language: "en",
        mode: "ai",
      }),
    ).rejects.toMatchObject({ code: "unauthorized" });
  });

  it("auto mode keeps legacy fallback to local when AI is not configured", async () => {
    vi.mocked(isAIConfigured).mockResolvedValue(false);

    const result = await analyzeJob({
      profile: testProfile(),
      jobDescription: "We need a senior operations manager.",
      language: "en",
    });

    expect(result.engine).toBe("local");
    expect(completeForTask).not.toHaveBeenCalled();
  });
});
