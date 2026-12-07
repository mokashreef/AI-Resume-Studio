import type { ID } from "./profile";
import type { ResumeLanguage } from "./resume";

export type ProviderKind = "openai" | "anthropic" | "gemini";

/**
 * AI work is routed per task so a user can keep, for example, a local model for
 * CV parsing while using a cloud model for job analysis.
 */
export const AI_TASKS = [
  "cv-extraction",
  "job-analysis",
  "resume-generation",
  "cover-letter",
] as const;

export type AITask = (typeof AI_TASKS)[number];

export interface AIProvider {
  id: ID;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  /** True when a key is stored in the OS credential vault. Never the key itself. */
  hasKey: boolean;
  /** Keychain reference, not the secret. */
  secretRef: string;
  temperature: number;
  maxTokens: number;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AISettings {
  /** Legacy default; `null` means "use the provider marked as default". */
  providerId: ID | null;
  /** Per-task provider overrides. A missing entry falls back to the default. */
  taskProviders: Partial<Record<AITask, ID | null>>;
  /** Optional per-task model override; empty means the provider's own model. */
  taskModels: Partial<Record<AITask, string>>;
  /**
   * When enabled, a failed task may retry with another configured provider.
   * This is opt-in because it can send profile text to a different vendor.
   */
  fallbackEnabled: boolean;
  language: ResumeLanguage;
  defaultTemperature: number;
  defaultMaxTokens: number;
  sendProfileDataConsent: boolean;
  requestTimeoutMs: number;
}

export interface AIParams {
  temperature: number;
  maxTokens: number;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AIRequest extends AIParams {
  messages: ChatMessage[];
  /** Ask the provider for a JSON object when supported. */
  json?: boolean;
  signal?: AbortSignal;
}

export interface AIUsage {
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface AIResponse {
  text: string;
  usage: AIUsage;
  model: string;
  providerName: string;
}

export type AIErrorCode =
  | "missing-config"
  | "missing-key"
  | "unauthorized"
  | "rate-limit"
  | "timeout"
  | "network"
  | "server"
  | "bad-request"
  | "token-limit"
  | "invalid-response"
  | "incomplete-analysis"
  | "aborted"
  | "unknown";

export class AIServiceError extends Error {
  readonly code: AIErrorCode;
  readonly retryable: boolean;
  readonly status?: number;
  readonly details?: string;

  constructor(
    code: AIErrorCode,
    message: string,
    options: { retryable?: boolean; status?: number; details?: string } = {},
  ) {
    super(message);
    this.name = "AIServiceError";
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.status = options.status;
    this.details = options.details;
  }
}

export const PROVIDER_PRESETS: Record<
  ProviderKind,
  { label: string; baseUrl: string; models: string[]; docs: string }
> = {
  openai: {
    label: "OpenAI-compatible",
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4.1"],
    docs: "https://platform.openai.com/docs/api-reference",
  },
  anthropic: {
    label: "Anthropic",
    baseUrl: "https://api.anthropic.com",
    models: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-opus-4-1"],
    docs: "https://docs.anthropic.com/en/api/getting-started",
  },
  gemini: {
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
    docs: "https://ai.google.dev/gemini-api/docs",
  },
};

/** OpenAI-compatible providers shown as one-click presets in AI settings. */
export interface OpenAICompatiblePreset {
  label: string;
  baseUrl: string;
  model: string;
  /** Free-tier or rate-limit note shown next to the preset. */
  note?: string;
}

/**
 * Free-tier and community providers that speak the OpenAI chat-completions
 * protocol. They all use the same adapter; only the endpoint and model differ.
 */
export const FREE_PRESETS: readonly OpenAICompatiblePreset[] = [
  {
    label: "Pollinations",
    baseUrl: "https://text.pollinations.ai/openai",
    model: "openai-fast",
    note: "Free key · anonymous browser calls are blocked",
  },
  {
    label: "GitHub Models",
    baseUrl: "https://models.github.ai/inference",
    model: "openai/gpt-4o-mini",
    note: "Free tier · GitHub token",
  },
  {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "meta-llama/llama-3.3-70b-instruct:free",
    note: "Free :free models",
  },
  {
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    note: "Free tier",
  },
  {
    label: "Mistral",
    baseUrl: "https://api.mistral.ai/v1",
    model: "mistral-small-latest",
    note: "Free experiment tier",
  },
  {
    label: "Cerebras",
    baseUrl: "https://api.cerebras.ai/v1",
    model: "llama3.1-8b",
    note: "Free tier",
  },
  {
    label: "Hugging Face",
    baseUrl: "https://router.huggingface.co/v1",
    model: "meta-llama/Llama-3.3-70B-Instruct",
    note: "Free credits",
  },
];

/** Known local endpoints, exposed as presets in AI settings. */
export const LOCAL_PRESETS: readonly OpenAICompatiblePreset[] = [
  { label: "Ollama", baseUrl: "http://localhost:11434/v1", model: "llama3.1" },
  { label: "LM Studio", baseUrl: "http://localhost:1234/v1", model: "local-model" },
  { label: "llama.cpp server", baseUrl: "http://localhost:8080/v1", model: "local-model" },
];
