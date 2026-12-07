import type { JobAnalysisResult } from "@/types/analysis";
import type { Profile } from "@/types/profile";
import type { ResumeLanguage } from "@/types/resume";
import { AIServiceError } from "@/types/ai";
import { completeForTask, isAIConfigured } from "@/lib/ai/client";
import { buildProviderChain, chainSendsDataOffDevice } from "@/lib/ai/selection";
import { runAIAnalysis } from "@/lib/ai/analysis/pipeline";
import { settingsRepository } from "@/lib/db/repositories/settings";
import { aiProviderRepository } from "@/lib/db/repositories/aiProviders";
import { analyzeLocally } from "@/lib/local/analyze";

export type AnalysisMode = "ai" | "local" | "auto";

/**
 * Job analysis is routed through the "job-analysis" task.
 *
 * - `local` always runs the deterministic matcher and never touches the network.
 * - `ai` always contacts the configured provider; configuration/consent/network
 *   failures are surfaced to the caller and are never replaced by local data.
 * - `auto` preserves the legacy behaviour: AI when a provider and consent are
 *   available, otherwise local. The UI uses explicit modes, while older callers
 *   can keep using the default.
 */
export async function analyzeJob(input: {
  profile: Profile;
  jobDescription: string;
  language: ResumeLanguage;
  mode?: AnalysisMode;
  providerId?: string;
  forceLocal?: boolean;
}): Promise<JobAnalysisResult> {
  const local = () => analyzeLocally(input.profile, input.jobDescription, input.language);
  const mode: AnalysisMode = input.forceLocal ? "local" : input.mode ?? "auto";

  if (!input.jobDescription.trim()) return local();
  if (mode === "local") return local();

  const [configured, settings, providers] = await Promise.all([
    isAIConfigured(),
    settingsRepository.getAI(),
    aiProviderRepository.list(),
  ]);
  if (!configured) {
    if (mode === "ai") {
      throw new AIServiceError(
        "missing-config",
        "No AI provider is configured. Add a provider in AI settings, or choose local analysis.",
      );
    }
    return local();
  }
  // Consent is about data leaving the device. Loopback/LAN model servers are
  // processed locally, so they work without turning on cloud data sharing.
  const needsConsent = chainSendsDataOffDevice(
    buildProviderChain("job-analysis", settings, providers, input.providerId),
  );
  if (needsConsent && !settings.sendProfileDataConsent) {
    if (mode === "ai") {
      throw new AIServiceError(
        "missing-config",
        "Data sharing consent has not been confirmed. Enable it in AI settings, or choose local analysis.",
      );
    }
    return local();
  }

  let requests = 0;
  let matchRequests = 0;
  let matchSucceeded = false;
  const usedResponses = new Map<string, { providerName: string; model: string }>();

  const result = await runAIAnalysis(input, async ({ stage, system, user, maxTokens }) => {
    if (stage === "match") matchRequests += 1;
    requests += 1;
    const response = await completeForTask(
      "job-analysis",
      {
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.15,
        maxTokens,
        json: true,
      },
      { providerId: input.providerId, respectProviderLimit: true },
    );
    if (stage === "match") matchSucceeded = true;
    const key = `${response.providerName}\u0000${response.model}`;
    if (!usedResponses.has(key)) {
      usedResponses.set(key, { providerName: response.providerName, model: response.model });
    }
    return response.text;
  });

  const first = [...usedResponses.values()][0];
  if (first) {
    result.provenance = {
      providerName: first.providerName,
      model: first.model,
      requests,
      fallbackUsed: usedResponses.size > 1,
      matchSource: matchSucceeded && matchRequests > 0 ? "ai" : "deterministic",
    };
  } else {
    // This should be unreachable: extraction stages always make at least three
    // requests. Keep an explicit provenance marker rather than implying AI.
    result.provenance = {
      providerName: "unknown",
      model: "unknown",
      requests,
      matchSource: "deterministic",
    };
  }

  return result;
}
