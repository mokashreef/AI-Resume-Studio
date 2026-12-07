import {
  AIServiceError,
  type AIProvider,
  type AIRequest,
  type AIResponse,
  type AISettings,
  type AITask,
} from "@/types/ai";
import { aiProviderRepository } from "@/lib/db/repositories/aiProviders";
import { defaultAISettings, settingsRepository } from "@/lib/db/repositories/settings";
import { getSecret } from "@/lib/security/secrets";
import { callProvider, isLocalEndpoint, testProviderConnection } from "./http";
import {
  buildProviderChain,
  chainSendsDataOffDevice,
  providerSendsDataOffDevice,
  resolveMaxTokens,
  taskModelFor,
} from "./selection";

export interface AIContext {
  provider: AIProvider;
  settings: AISettings;
  apiKey: string | null;
}

export async function loadAISettings(): Promise<AISettings> {
  return settingsRepository.getAI();
}

export async function resolveProvider(providerId?: string): Promise<AIProvider> {
  const provider = providerId ? await aiProviderRepository.get(providerId) : await aiProviderRepository.getDefault();
  if (!provider) {
    throw new AIServiceError("missing-config", "No AI provider is configured.");
  }
  return provider;
}

/** Local endpoints work without a stored key. */
function needsApiKey(provider: AIProvider): boolean {
  if (provider.kind !== "openai") return true;
  return !isLocalEndpoint(provider.baseUrl);
}

export async function getAIContext(providerId?: string): Promise<AIContext> {
  const [provider, settings] = await Promise.all([resolveProvider(providerId), loadAISettings()]);
  const apiKey = await getSecret(provider.secretRef);
  if (needsApiKey(provider) && !apiKey) {
    throw new AIServiceError("missing-key", `No API key is stored for ${provider.name}.`);
  }
  return { provider, settings, apiKey };
}

export async function isAIConfigured(): Promise<boolean> {
  try {
    const providers = await aiProviderRepository.list();
    // Any configured provider can serve at least one task. Key-optional local
    // endpoints count without a secret.
    return providers.some((provider) => !needsApiKey(provider) || provider.hasKey);
  } catch {
    return false;
  }
}

export async function requireConsent(): Promise<void> {
  const settings = await settingsRepository.getAI().catch(() => defaultAISettings);
  if (!settings.sendProfileDataConsent) {
    throw new AIServiceError("missing-config", "Data sharing consent has not been confirmed in AI settings.");
  }
}

/**
 * Whether a task's actual provider chain would send data off the device.
 * Loopback/LAN OpenAI-compatible endpoints are processed locally and do not
 * need cloud data-sharing consent. Fallback providers are part of the chain,
 * so enabling fallback to a cloud provider still requires consent.
 */
export async function taskSendsDataOffDevice(task: AITask, providerId?: string): Promise<boolean> {
  const [settings, providers] = await Promise.all([loadAISettings(), aiProviderRepository.list()]);
  return chainSendsDataOffDevice(buildProviderChain(task, settings, providers, providerId));
}

/**
 * Task-aware completion entry point.
 *
 * The provider chain is deterministic (explicit override → task preference →
 * default provider). Additional providers are only tried when the user enabled
 * fallback in AI settings; a retry therefore never sends profile text to a new
 * vendor without consent.
 */
export async function completeForTask(
  task: AITask,
  request: AIRequest,
  options: { providerId?: string; requireConsent?: boolean; respectProviderLimit?: boolean } = {},
): Promise<AIResponse> {
  const [settings, providers] = await Promise.all([loadAISettings(), aiProviderRepository.list()]);
  const chain = buildProviderChain(task, settings, providers, options.providerId);
  if (!chain.length) {
    throw new AIServiceError("missing-config", "No AI provider is configured.");
  }
  if (options.requireConsent !== false && chainSendsDataOffDevice(chain)) {
    await requireConsent();
  }

  let lastError: unknown = null;
  for (const provider of chain) {
    const apiKey = await getSecret(provider.secretRef);
    if (needsApiKey(provider) && !apiKey) {
      lastError = new AIServiceError("missing-key", `No API key is stored for ${provider.name}.`);
      continue;
    }
    try {
      return await callProvider(
        {
          kind: provider.kind,
          baseUrl: provider.baseUrl,
          model: taskModelFor(task, settings, provider),
          apiKey,
        },
        {
          ...request,
          temperature: request.temperature ?? provider.temperature ?? settings.defaultTemperature,
          maxTokens: resolveMaxTokens(
            request.maxTokens ?? provider.maxTokens ?? settings.defaultMaxTokens,
            provider.maxTokens,
            options.respectProviderLimit ?? false,
          ),
        },
        {
          timeoutMs: settings.requestTimeoutMs || defaultAISettings.requestTimeoutMs,
          providerName: provider.name,
        },
      );
    } catch (error) {
      lastError = error;
      if (error instanceof AIServiceError && error.code === "aborted") throw error;
      // Continue only when the chain contains another provider (fallback was
      // explicitly enabled when the chain was built).
    }
  }

  if (lastError instanceof Error) throw lastError;
  throw new AIServiceError("unknown", "The request could not be completed.");
}

/** Default/legacy completion path that does not apply task routing. */
export async function complete(
  request: AIRequest,
  options: { providerId?: string; requireConsent?: boolean; respectProviderLimit?: boolean } = {},
): Promise<AIResponse> {
  const context = await getAIContext(options.providerId);
  const { provider, settings, apiKey } = context;
  if (options.requireConsent !== false && providerSendsDataOffDevice(provider)) {
    await requireConsent();
  }
  return callProvider(
    {
      kind: provider.kind,
      baseUrl: provider.baseUrl,
      model: provider.model,
      apiKey,
    },
    {
      ...request,
      temperature: request.temperature ?? provider.temperature ?? settings.defaultTemperature,
      maxTokens: request.maxTokens ?? provider.maxTokens ?? settings.defaultMaxTokens,
    },
    {
      timeoutMs: settings.requestTimeoutMs || defaultAISettings.requestTimeoutMs,
      providerName: provider.name,
    },
  );
}

export async function testProvider(
  provider: AIProvider,
  apiKeyOverride?: string,
): Promise<{ ok: boolean; detail: string; latencyMs: number }> {
  const key = apiKeyOverride?.trim() || (await getSecret(provider.secretRef));
  if (needsApiKey(provider) && !key) {
    throw new AIServiceError("missing-key", "Enter an API key before testing.");
  }
  const settings = await settingsRepository.getAI().catch(() => defaultAISettings);
  return testProviderConnection(
    { kind: provider.kind, baseUrl: provider.baseUrl, model: provider.model, apiKey: key },
    Math.min(settings.requestTimeoutMs || 45_000, 45_000),
  );
}

/** Convert a thrown error into a localized, safe-to-display message. */
export function describeAIError(
  error: unknown,
  t: (key: import("@/lib/i18n").TranslationKey, vars?: Record<string, string | number>) => string,
): string {
  if (error instanceof AIServiceError) {
    const keys: Partial<Record<AIServiceError["code"], import("@/lib/i18n").TranslationKey>> = {
      "bad-request": "error.ai.badRequest",
      unauthorized: "error.ai.unauthorized",
      "rate-limit": "error.ai.rateLimit",
      timeout: "error.ai.timeout",
      network: "error.ai.network",
      server: "error.ai.server",
      "token-limit": "error.ai.tokenLimit",
      "invalid-response": "error.ai.invalidResponse",
      "incomplete-analysis": "error.ai.incompleteAnalysis",
      "missing-key": "error.ai.missingKey",
      "missing-config": "error.ai.missingConfig",
      aborted: "error.ai.aborted",
    };
    const key = keys[error.code];
    const base = key ? t(key) : t("error.ai.unknown");
    return error.details && error.code === "bad-request" ? `${base} ${error.details.slice(0, 180)}` : base;
  }
  return t("error.ai.unknown");
}

export type { AIRequest, AIResponse };
