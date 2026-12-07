import { AIServiceError, type AIProvider, type AITask } from "@/types/ai";
import { isLocalEndpoint } from "./http";

/** The subset of settings used by routing. Kept small so it is easy to test. */
export interface TaskRoutingSettings {
  providerId: string | null;
  taskProviders?: Partial<Record<AITask, string | null>>;
  taskModels?: Partial<Record<AITask, string>>;
  fallbackEnabled?: boolean;
}

export function preferredProviderId(task: AITask, settings: TaskRoutingSettings): string | null {
  return settings.taskProviders?.[task] ?? settings.providerId ?? null;
}

/** A per-task model override, or the provider's configured model. */
export function taskModelFor(task: AITask, settings: TaskRoutingSettings, provider: AIProvider): string {
  return settings.taskModels?.[task]?.trim() || provider.model;
}

/**
 * Analysis stages deliberately respect the provider's configured output cap.
 * Long-form generation keeps its own budget so an older 3,000-token provider
 * setting does not silently truncate a resume.
 */
export function resolveMaxTokens(requested: number, providerLimit: number, respectProviderLimit: boolean): number {
  if (!respectProviderLimit) return requested;
  return providerLimit > 0 ? Math.min(requested, providerLimit) : requested;
}

/**
 * Build the ordered provider chain for a task.
 *
 * Order: explicit override → task preference → user default → provider marked
 * as default. Additional providers are appended only when the user explicitly
 * enabled fallback, so profile text is never silently sent to another vendor.
 */
/**
 * A provider sends profile data off the device unless it is an
 * OpenAI-compatible endpoint on loopback or a private network. Cloud kinds
 * (Anthropic, Gemini) always leave the device, even through a local proxy.
 */
export function providerSendsDataOffDevice(
  provider: Pick<AIProvider, "kind" | "baseUrl">,
): boolean {
  return provider.kind !== "openai" || !isLocalEndpoint(provider.baseUrl);
}

/** True when any provider in the chain needs explicit cloud data consent. */
export function chainSendsDataOffDevice(
  chain: Array<Pick<AIProvider, "kind" | "baseUrl">>,
): boolean {
  return chain.some(providerSendsDataOffDevice);
}

export function buildProviderChain(
  task: AITask,
  settings: TaskRoutingSettings,
  providers: AIProvider[],
  explicitProviderId?: string,
): AIProvider[] {
  if (!providers.length) return [];

  const byId = new Map(providers.map((provider) => [provider.id, provider]));
  if (explicitProviderId) {
    const explicit = byId.get(explicitProviderId);
    if (!explicit) {
      throw new AIServiceError("missing-config", "The selected provider no longer exists.");
    }
    // An explicit caller request is authoritative; fallback may still follow it
    // when enabled, but it can never be replaced by a different primary.
    return withFallback([explicit], settings.fallbackEnabled ? providers : [], explicit.id);
  }

  const chain: AIProvider[] = [];
  const push = (id: string | null | undefined) => {
    if (!id) return;
    const provider = byId.get(id);
    if (provider && !chain.some((item) => item.id === provider.id)) chain.push(provider);
  };

  push(preferredProviderId(task, settings));
  if (!chain.length) push(providers.find((provider) => provider.isDefault)?.id);
  if (!chain.length) push(providers[0]?.id);

  if (settings.fallbackEnabled) {
    for (const provider of providers) push(provider.id);
  }

  return chain;
}

function withFallback(primary: AIProvider[], fallback: AIProvider[], primaryId: string): AIProvider[] {
  const chain = [...primary];
  for (const provider of fallback) {
    if (provider.id !== primaryId && !chain.some((item) => item.id === provider.id)) {
      chain.push(provider);
    }
  }
  return chain;
}
