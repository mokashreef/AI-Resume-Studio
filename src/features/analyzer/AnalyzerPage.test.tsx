// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AIServiceError } from "@/types/ai";
import { AnalyzerPage } from "./AnalyzerPage";
import { analyzeJob } from "@/lib/ai/tasks/analyzeJob";
import { isAIConfigured } from "@/lib/ai/client";
import { settingsRepository } from "@/lib/db/repositories/settings";
import { aiProviderRepository } from "@/lib/db/repositories/aiProviders";
import { toast } from "@/lib/store/toasts";

afterEach(cleanup);

vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));

vi.mock("@/lib/store/profile", () => ({
  useProfileStore: (selector: (state: unknown) => unknown) =>
    selector({
      profile: {
        id: "profile_1",
        personal: { fullName: "Sara Al-Hassan" },
        experiences: [],
        projects: [],
        skills: [],
      },
    }),
}));

vi.mock("@/lib/store/ui", () => ({
  useUIStore: (selector: (state: unknown) => unknown) => selector({ language: "en" }),
}));

vi.mock("@/lib/bootstrap", () => ({
  useAIStatusStore: (selector: (state: unknown) => unknown) =>
    selector({ refresh: vi.fn(async () => undefined) }),
}));

vi.mock("@/lib/store/toasts", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/ai/tasks/analyzeJob", () => ({ analyzeJob: vi.fn() }));

vi.mock("@/lib/ai/client", () => ({
  isAIConfigured: vi.fn(),
  describeAIError: vi.fn(() => "provider error"),
}));

vi.mock("@/lib/db/repositories/settings", () => ({
  settingsRepository: { getAI: vi.fn() },
}));

vi.mock("@/lib/db/repositories/aiProviders", () => ({
  aiProviderRepository: { list: vi.fn() },
}));

vi.mock("@/lib/db/repositories/applications", () => ({
  applicationRepository: { create: vi.fn() },
  activityRepository: { log: vi.fn() },
}));

const provider = {
  id: "prov_1",
  name: "Ollama",
  kind: "openai" as const,
  baseUrl: "http://localhost:11434/v1",
  model: "llama3.1",
  hasKey: false,
  secretRef: "prov_1",
  temperature: 0.4,
  maxTokens: 3000,
  isDefault: true,
  createdAt: "",
  updatedAt: "",
};

const cloudProvider = {
  ...provider,
  id: "prov_cloud",
  name: "Cloud provider",
  baseUrl: "https://api.example.com/v1",
  hasKey: true,
};

const settings = (overrides: Record<string, unknown> = {}) => ({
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
});

const aiResult = {
  engine: "ai" as const,
  analyzedAt: new Date().toISOString(),
  analysis: {
    jobTitle: "Operations Manager",
    company: "Acme",
    seniority: "Senior",
    employmentType: "Full-time",
    location: "Dubai",
    requiredYears: 5,
    requiredSkills: ["SQL"],
    preferredSkills: [],
    education: [],
    responsibilities: [],
    technicalRequirements: [],
    keywords: [],
    languageRequirements: [],
    summary: "Lead operations.",
  },
  match: {
    score: 80,
    summary: "Strong evidence.",
    strengths: [],
    missing: [],
    unverified: [],
    relevantExperienceIds: [],
    relevantProjectIds: [],
    relevantSkills: [],
    recommendations: [],
    weaknesses: [],
  },
  provenance: {
    providerName: "Ollama",
    model: "llama3.1",
    requests: 4,
    fallbackUsed: false,
    matchSource: "ai" as const,
  },
};

const jobText = "We need a senior operations manager with SQL and logistics experience.";

describe("AnalyzerPage AI/local integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isAIConfigured).mockResolvedValue(true);
    vi.mocked(settingsRepository.getAI).mockResolvedValue(settings());
    vi.mocked(aiProviderRepository.list).mockResolvedValue([provider]);
    vi.mocked(analyzeJob).mockResolvedValue(aiResult);
  });

  it("defaults to AI and sends the actual mode plus renders provider provenance", async () => {
    render(<AnalyzerPage />);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /AI-powered/i }).getAttribute("aria-pressed")).toBe("true"),
    );
    fireEvent.change(screen.getByPlaceholderText("Paste the full job posting here…"), {
      target: { value: jobText },
    });
    fireEvent.click(screen.getByRole("button", { name: /Analyze match/i }));

    await waitFor(() => expect(analyzeJob).toHaveBeenCalledTimes(1));
    expect(vi.mocked(analyzeJob).mock.calls[0]?.[0]).toMatchObject({ mode: "ai" });
    await waitFor(() =>
      expect(screen.getByTestId("analysis-provenance").textContent).toContain("Ollama · llama3.1"),
    );
  });

  it("runs only the local matcher when Local is selected", async () => {
    render(<AnalyzerPage />);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /AI-powered/i }).getAttribute("aria-pressed")).toBe("true"),
    );
    fireEvent.click(screen.getByRole("button", { name: /^Local$/ }));
    fireEvent.change(screen.getByPlaceholderText("Paste the full job posting here…"), {
      target: { value: jobText },
    });
    fireEvent.click(screen.getByRole("button", { name: /Analyze match/i }));

    await waitFor(() => expect(analyzeJob).toHaveBeenCalledTimes(1));
    expect(vi.mocked(analyzeJob).mock.calls[0]?.[0]).toMatchObject({ mode: "local" });
  });

  it("allows a local model server without cloud data-sharing consent", async () => {
    vi.mocked(settingsRepository.getAI).mockResolvedValue(settings({ sendProfileDataConsent: false }));
    render(<AnalyzerPage />);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /AI-powered/i }).getAttribute("aria-pressed")).toBe("true"),
    );
    fireEvent.change(screen.getByPlaceholderText("Paste the full job posting here…"), {
      target: { value: jobText },
    });
    fireEvent.click(screen.getByRole("button", { name: /Analyze match/i }));

    await waitFor(() => expect(analyzeJob).toHaveBeenCalledTimes(1));
    expect(vi.mocked(analyzeJob).mock.calls[0]?.[0]).toMatchObject({ mode: "ai" });
  });

  it("blocks AI mode for a cloud provider without consent instead of silently running locally", async () => {
    vi.mocked(settingsRepository.getAI).mockResolvedValue(settings({ sendProfileDataConsent: false }));
    vi.mocked(aiProviderRepository.list).mockResolvedValue([cloudProvider]);
    render(<AnalyzerPage />);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /AI-powered/i }).getAttribute("aria-pressed")).toBe("false"),
    );
    fireEvent.click(screen.getByRole("button", { name: /AI-powered/i }));
    fireEvent.change(screen.getByPlaceholderText("Paste the full job posting here…"), {
      target: { value: jobText },
    });
    fireEvent.click(screen.getByRole("button", { name: /Analyze match/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(analyzeJob).not.toHaveBeenCalled();
  });

  it("surfaces a provider failure without rendering a local result", async () => {
    vi.mocked(analyzeJob).mockRejectedValue(new AIServiceError("unauthorized", "bad key"));
    render(<AnalyzerPage />);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /AI-powered/i }).getAttribute("aria-pressed")).toBe("true"),
    );
    fireEvent.change(screen.getByPlaceholderText("Paste the full job posting here…"), {
      target: { value: jobText },
    });
    fireEvent.click(screen.getByRole("button", { name: /Analyze match/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.queryByTestId("analysis-provenance")).toBeNull();
  });
});
