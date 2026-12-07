import { describe, expect, it } from "vitest";
import type { AIProvider, AITask } from "@/types/ai";
import {
  buildProviderChain,
  chainSendsDataOffDevice,
  preferredProviderId,
  providerSendsDataOffDevice,
  resolveMaxTokens,
  taskModelFor,
} from "./selection";

const provider = (
  id: string,
  options: { isDefault?: boolean; model?: string } = {},
): AIProvider => ({
  id,
  name: id,
  kind: "openai",
  baseUrl: `https://${id}.example/v1`,
  model: options.model ?? `${id}-model`,
  hasKey: true,
  secretRef: `provider-${id}`,
  temperature: 0.2,
  maxTokens: 1000,
  isDefault: options.isDefault ?? false,
  createdAt: "",
  updatedAt: "",
});

const providers = [
  provider("alpha", { isDefault: true }),
  provider("beta", { model: "beta-large" }),
  provider("gamma"),
];

const settings = {
  providerId: null,
  taskProviders: {} as Partial<Record<AITask, string | null>>,
  taskModels: {} as Partial<Record<AITask, string>>,
  fallbackEnabled: false,
};

describe("cloud data-sharing consent", () => {
  it("treats loopback and private-network OpenAI endpoints as local", () => {
    expect(providerSendsDataOffDevice({ kind: "openai", baseUrl: "http://localhost:11434/v1" })).toBe(false);
    expect(providerSendsDataOffDevice({ kind: "openai", baseUrl: "http://192.168.1.20:1234/v1" })).toBe(false);
    expect(providerSendsDataOffDevice({ kind: "openai", baseUrl: "https://api.openai.com/v1" })).toBe(true);
  });

  it("always treats Anthropic and Gemini as off-device, even through a local proxy", () => {
    expect(providerSendsDataOffDevice({ kind: "anthropic", baseUrl: "http://localhost:8080" })).toBe(true);
    expect(providerSendsDataOffDevice({ kind: "gemini", baseUrl: "http://localhost:8080" })).toBe(true);
  });

  it("requires consent when an enabled fallback provider is in the cloud", () => {
    const local = { ...provider("local"), baseUrl: "http://localhost:11434/v1" };
    expect(chainSendsDataOffDevice([local])).toBe(false);
    expect(chainSendsDataOffDevice([local, provider("cloud")])).toBe(true);
  });
});

describe("task provider selection", () => {
  it("uses the task-specific provider before the default", () => {
    const chain = buildProviderChain(
      "job-analysis",
      { ...settings, taskProviders: { "job-analysis": "beta" } },
      providers,
    );
    expect(chain.map((item) => item.id)).toEqual(["beta"]);
  });

  it("falls back to the provider marked as default when no task route exists", () => {
    const chain = buildProviderChain("resume-generation", settings, providers);
    expect(chain.map((item) => item.id)).toEqual(["alpha"]);
  });

  it("applies an optional per-task model override", () => {
    const routed = { ...settings, taskModels: { "cv-extraction": "tiny-local" } };
    const beta = providers[1]!;
    expect(taskModelFor("cv-extraction", routed, beta)).toBe("tiny-local");
    expect(taskModelFor("cover-letter", routed, beta)).toBe("beta-large");
  });

  it("does not try other providers when fallback is disabled", () => {
    const chain = buildProviderChain(
      "job-analysis",
      { ...settings, taskProviders: { "job-analysis": "beta" }, fallbackEnabled: false },
      providers,
    );
    expect(chain).toHaveLength(1);
    expect(chain[0]?.id).toBe("beta");
  });

  it("appends every configured provider once when fallback is enabled", () => {
    const chain = buildProviderChain(
      "job-analysis",
      { ...settings, taskProviders: { "job-analysis": "beta" }, fallbackEnabled: true },
      providers,
    );
    expect(chain.map((item) => item.id)).toEqual(["beta", "alpha", "gamma"]);
  });

  it("honours an explicit caller provider as the primary", () => {
    const chain = buildProviderChain(
      "job-analysis",
      { ...settings, taskProviders: { "job-analysis": "beta" }, fallbackEnabled: true },
      providers,
      "gamma",
    );
    expect(chain.map((item) => item.id)).toEqual(["gamma", "alpha", "beta"]);
  });

  it("rejects an explicit provider id that no longer exists", () => {
    expect(() => buildProviderChain("job-analysis", settings, providers, "deleted")).toThrow(
      /no longer exists/i,
    );
  });

  it("keeps credentials isolated per provider", () => {
    // Every task chain points at one provider with its own secret reference;
    // the transport is handed only that provider's key.
    const secretRefs = new Set<string>();
    for (const task of ["cv-extraction", "job-analysis", "resume-generation", "cover-letter"] as const) {
      const chain = buildProviderChain(
        task,
        { ...settings, taskProviders: { [task]: "beta" } },
        providers,
      );
      expect(chain).toHaveLength(1);
      secretRefs.add(chain[0]!.secretRef);
    }
    expect([...secretRefs]).toEqual(["provider-beta"]);
    expect(new Set(providers.map((item) => item.secretRef)).size).toBe(providers.length);
  });

  it("respects a lower provider output limit only when asked", () => {
    expect(resolveMaxTokens(1000, 500, true)).toBe(500);
    expect(resolveMaxTokens(1000, 3000, true)).toBe(1000);
    expect(resolveMaxTokens(4500, 3000, false)).toBe(4500);
    expect(resolveMaxTokens(1000, 0, true)).toBe(1000);
  });

  it("returns the task preference helper value", () => {
    expect(
      preferredProviderId("cover-letter", {
        ...settings,
        taskProviders: { "cover-letter": "gamma" },
      }),
    ).toBe("gamma");
  });
});
