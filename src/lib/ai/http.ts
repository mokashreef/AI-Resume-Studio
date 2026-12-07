import { AIServiceError, type AIRequest, type AIResponse, type ProviderKind } from "@/types/ai";
import { redactSecrets } from "@/lib/security/secrets";

export interface ProviderRuntime {
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  apiKey: string | null;
}

/**
 * Capabilities differ even between OpenAI-compatible providers. These are
 * inferred from the endpoint/model and can be relaxed automatically when a
 * provider rejects a parameter.
 */
export interface ProviderCapabilities {
  /** Whether `response_format: { type: "json_object" }` is safe to send. */
  jsonMode: boolean;
  maxTokensParam: "max_tokens" | "max_completion_tokens";
  supportsTemperature: boolean;
  /** Hard output cap observed/known for the endpoint, or null when unknown. */
  maxOutputTokens: number | null;
}

const trimBase = (url: string): string => url.trim().replace(/\/+$/, "");

export function isLocalEndpoint(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (hostname === "localhost" || hostname === "::1" || hostname === "0.0.0.0") return true;
    if (hostname.endsWith(".local")) return true;
    // Loopback and private IPv4 ranges. These never leave the local network, so
    // a local model on another machine should not require cloud consent.
    const octets = hostname.split(".").map(Number);
    if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
      return false;
    }
    const [a, b] = octets as [number, number, number, number];
    return (
      a === 127 ||
      a === 10 ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31)
    );
  } catch {
    return false;
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function providerCapabilities(config: Pick<ProviderRuntime, "kind" | "baseUrl" | "model">): ProviderCapabilities {
  const host = hostOf(config.baseUrl);
  // Pollinations' anonymous tier rejects browser-origin calls and caps output
  // at 1,500 tokens. Prompt-only JSON is more portable there than json_object.
  const pollinations = host.endsWith("pollinations.ai");
  const reasoningModel = config.kind === "openai" && /^o[1-4](?:-|$)/i.test(config.model.trim());
  return {
    jsonMode: !pollinations,
    maxTokensParam: reasoningModel ? "max_completion_tokens" : "max_tokens",
    supportsTemperature: !reasoningModel,
    maxOutputTokens: pollinations ? 1500 : null,
  };
}

interface RawResponse {
  status: number;
  ok: boolean;
  body: string;
}

function headersFor(kind: ProviderKind, apiKey: string | null): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (kind === "openai" && apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (kind === "anthropic") {
    if (apiKey) headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
    // Required by Anthropic when calls originate from a browser/webview.
    headers["anthropic-dangerous-direct-browser-access"] = "true";
  }
  if (kind === "gemini" && apiKey) {
    // Keep the key out of the URL so it cannot leak through proxy or server
    // access logs. Gemini accepts this header as an alternative to ?key=.
    headers["x-goog-api-key"] = apiKey;
  }
  return headers;
}

interface BodyOptions {
  jsonMode: boolean;
  maxTokensParam: ProviderCapabilities["maxTokensParam"];
  includeTemperature: boolean;
}

function buildBody(config: ProviderRuntime, request: AIRequest, options: BodyOptions) {
  const system = request.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const conversation = request.messages.filter((m) => m.role !== "system");
  const jsonInstruction = request.json
    ? "\n\nReturn only a single valid JSON object. No markdown fences, no commentary."
    : "";

  if (config.kind === "openai") {
    return {
      model: config.model,
      messages: [{ role: "system", content: system + jsonInstruction }, ...conversation],
      ...(options.includeTemperature ? { temperature: request.temperature } : {}),
      [options.maxTokensParam]: request.maxTokens,
      ...(request.json && options.jsonMode ? { response_format: { type: "json_object" } } : {}),
    };
  }

  if (config.kind === "anthropic") {
    return {
      model: config.model,
      system: system + jsonInstruction,
      messages: conversation.map((message) => ({ role: message.role, content: message.content })),
      ...(options.includeTemperature ? { temperature: Math.min(request.temperature, 1) } : {}),
      max_tokens: request.maxTokens,
    };
  }

  return {
    systemInstruction: { parts: [{ text: system + jsonInstruction }] },
    contents: conversation.map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    })),
    generationConfig: {
      ...(options.includeTemperature ? { temperature: request.temperature } : {}),
      maxOutputTokens: request.maxTokens,
      ...(request.json && options.jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };
}

function urlFor(config: ProviderRuntime): string {
  const base = trimBase(config.baseUrl);
  if (config.kind === "openai") {
    return base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
  }
  if (config.kind === "anthropic") {
    return base.endsWith("/messages") ? base : `${base}/v1/messages`;
  }
  return `${base}/models/${encodeURIComponent(config.model)}:generateContent`;
}

function parseBody(
  config: ProviderRuntime,
  body: string,
): { text: string; input: number | null; output: number | null; truncated: boolean } {
  const data = JSON.parse(body) as Record<string, unknown>;
  if (config.kind === "openai") {
    const choices = data.choices as
      | Array<{ message?: { content?: string | Array<{ text?: string }> }; finish_reason?: string }>
      | undefined;
    const content = choices?.[0]?.message?.content;
    const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((p) => p.text ?? "").join("") : "";
    const usage = data.usage as { prompt_tokens?: number; completion_tokens?: number } | undefined;
    const finish = choices?.[0]?.finish_reason;
    return {
      text,
      input: usage?.prompt_tokens ?? null,
      output: usage?.completion_tokens ?? null,
      truncated: finish === "length" || finish === "max_tokens",
    };
  }
  if (config.kind === "anthropic") {
    const content = data.content as Array<{ type?: string; text?: string }> | undefined;
    const text = (content ?? []).filter((part) => part.type === "text").map((part) => part.text ?? "").join("");
    const usage = data.usage as { input_tokens?: number; output_tokens?: number } | undefined;
    return {
      text,
      input: usage?.input_tokens ?? null,
      output: usage?.output_tokens ?? null,
      truncated: data.stop_reason === "max_tokens",
    };
  }
  const candidates = data.candidates as
    | Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>
    | undefined;
  const text = (candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? "").join("");
  const usage = data.usageMetadata as { promptTokenCount?: number; candidatesTokenCount?: number } | undefined;
  return {
    text,
    input: usage?.promptTokenCount ?? null,
    output: usage?.candidatesTokenCount ?? null,
    truncated: candidates?.[0]?.finishReason === "MAX_TOKENS",
  };
}

function providerErrorText(body: string): string {
  try {
    const data = JSON.parse(body) as Record<string, unknown>;
    const error = data.error as { message?: string } | string | undefined;
    if (typeof error === "string") return error;
    if (error?.message) return error.message;
    const message = data.message;
    if (typeof message === "string") return message;
  } catch {
    /* body is not JSON */
  }
  return body.slice(0, 400);
}

function mapHttpError(status: number, body: string, secret: string | null): AIServiceError {
  const detail = redactSecrets(providerErrorText(body), secret ? [secret] : []);
  const lowered = `${detail} ${body}`.toLowerCase();
  if (status === 401 || status === 403) {
    return new AIServiceError("unauthorized", detail || "Authentication failed.", { status, details: detail });
  }
  if (status === 429) {
    return new AIServiceError("rate-limit", detail || "Rate limit reached.", { status, retryable: true, details: detail });
  }
  if (
    status === 402 &&
    (lowered.includes("rate limit") || lowered.includes("free limit") || lowered.includes("quota"))
  ) {
    return new AIServiceError("rate-limit", detail || "The provider quota or rate limit has been reached.", {
      status,
      retryable: true,
      details: detail,
    });
  }
  if (
    status === 413 ||
    lowered.includes("context length") ||
    lowered.includes("token limit") ||
    lowered.includes("too many tokens") ||
    lowered.includes("maximum context")
  ) {
    return new AIServiceError("token-limit", detail || "The request exceeds the model context window.", {
      status,
      details: detail,
    });
  }
  if (status >= 500) {
    return new AIServiceError("server", detail || "Provider server error.", { status, retryable: true, details: detail });
  }
  return new AIServiceError("bad-request", detail || `Provider rejected the request (${status}).`, {
    status,
    details: detail,
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  external: AbortSignal | undefined,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new DOMException("timeout", "TimeoutError")), timeoutMs);
  const onAbort = () => controller.abort(new DOMException("aborted", "AbortError"));
  external?.addEventListener("abort", onAbort, { once: true });
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (external?.aborted) throw new AIServiceError("aborted", "Request cancelled.");
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new AIServiceError("timeout", "The provider took too long to respond.", { retryable: true });
    }
    throw new AIServiceError("network", "Could not reach the AI provider. Check the endpoint and your connection.");
  } finally {
    clearTimeout(timeout);
    external?.removeEventListener("abort", onAbort);
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function rejectsParameter(body: string, parameter: string): boolean {
  const lowered = body.toLowerCase();
  if (!lowered.includes(parameter)) return false;
  return (
    lowered.includes("unsupported") ||
    lowered.includes("not supported") ||
    lowered.includes("does not support") ||
    lowered.includes("unknown") ||
    lowered.includes("unrecognized") ||
    lowered.includes("instead") ||
    lowered.includes("use max_completion_tokens")
  );
}

export async function callProvider(
  config: ProviderRuntime,
  request: AIRequest,
  options: { timeoutMs: number; providerName: string; maxRetries?: number },
): Promise<AIResponse> {
  const url = urlFor(config);
  const headers = headersFor(config.kind, config.apiKey);
  const maxRetries = options.maxRetries ?? 2;
  const capabilities = providerCapabilities(config);
  const effectiveMaxTokens = Math.min(request.maxTokens, capabilities.maxOutputTokens ?? Number.POSITIVE_INFINITY);

  let jsonMode = capabilities.jsonMode;
  let maxTokensParam = capabilities.maxTokensParam;
  let includeTemperature = capabilities.supportsTemperature;
  let compatibilityRetries = 0;
  let attempt = 0;

  while (attempt <= maxRetries) {
    const body = JSON.stringify(
      buildBody(config, { ...request, maxTokens: effectiveMaxTokens }, { jsonMode, maxTokensParam, includeTemperature }),
    );
    const response = await fetchWithTimeout(
      url,
      { method: "POST", headers, body },
      options.timeoutMs,
      request.signal,
    );
    const raw: RawResponse = { status: response.status, ok: response.ok, body: await response.text() };

    if (!raw.ok) {
      // Some OpenAI-compatible vendors reject one parameter but accept the rest.
      // Relax only the offending capability, once per parameter. These retries
      // are separate from the transient-error retry budget.
      if (raw.status === 400 && compatibilityRetries < 3) {
        if (jsonMode && rejectsParameter(raw.body, "response_format")) {
          jsonMode = false;
          compatibilityRetries += 1;
          continue;
        }
        if (maxTokensParam === "max_tokens" && rejectsParameter(raw.body, "max_completion_tokens")) {
          maxTokensParam = "max_completion_tokens";
          compatibilityRetries += 1;
          continue;
        }
        if (includeTemperature && rejectsParameter(raw.body, "temperature")) {
          includeTemperature = false;
          compatibilityRetries += 1;
          continue;
        }
      }

      const error = mapHttpError(raw.status, raw.body, config.apiKey);
      if (error.retryable && attempt < maxRetries) {
        attempt += 1;
        await sleep(700 * 2 ** attempt + Math.random() * 300);
        continue;
      }
      throw error;
    }

    try {
      const parsed = parseBody(config, raw.body);
      if (parsed.truncated) {
        throw new AIServiceError(
          "token-limit",
          "The provider stopped because it reached its output limit.",
          { details: `finish_reason=length; output_tokens=${parsed.output ?? "unknown"}` },
        );
      }
      if (!parsed.text.trim()) {
        throw new AIServiceError("invalid-response", "The provider returned an empty response.", { retryable: true });
      }
      return {
        text: parsed.text,
        usage: { inputTokens: parsed.input, outputTokens: parsed.output },
        model: config.model,
        providerName: options.providerName,
      };
    } catch (error) {
      if (error instanceof AIServiceError) {
        if (error.code === "invalid-response" && attempt < maxRetries) {
          attempt += 1;
          await sleep(500);
          continue;
        }
        throw error;
      }
      throw new AIServiceError("invalid-response", "The provider returned an unreadable response.");
    }
  }

  throw new AIServiceError("unknown", "The request could not be completed.", { retryable: true });
}

/** Minimal round-trip used by the "Test connection" button. */
export async function testProviderConnection(
  config: ProviderRuntime,
  timeoutMs: number,
): Promise<{ ok: boolean; detail: string; latencyMs: number }> {
  const started = performance.now();
  const reply = await callProvider(
    config,
    {
      messages: [
        { role: "system", content: "You are a connectivity probe. Reply with the single word OK." },
        { role: "user", content: "Reply with OK." },
      ],
      temperature: 0,
      maxTokens: 16,
    },
    { timeoutMs, providerName: "connection test", maxRetries: 0 },
  );
  return {
    ok: true,
    detail: reply.text.trim().slice(0, 80),
    latencyMs: Math.round(performance.now() - started),
  };
}
