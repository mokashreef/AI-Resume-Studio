import { afterEach, describe, expect, it, vi } from "vitest";
import { callProvider, isLocalEndpoint } from "./http";

const okResponse = (content: string): Response =>
  ({
    status: 200,
    ok: true,
    text: async () =>
      JSON.stringify({
        choices: [{ message: { role: "assistant", content } }],
        usage: { prompt_tokens: 3, completion_tokens: 1 },
      }),
  }) as unknown as Response;

const request = { messages: [{ role: "user" as const, content: "ping" }], temperature: 0, maxTokens: 8 };

const rawResponse = (status: number, body: string): Response =>
  ({ status, ok: status >= 200 && status < 300, text: async () => body }) as unknown as Response;

const bodyOf = (fetchMock: ReturnType<typeof vi.fn>, index = 0): Record<string, unknown> =>
  JSON.parse(String(fetchMock.mock.calls[index]?.[1]?.body ?? "{}")) as Record<string, unknown>;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("provider endpoints", () => {
  it("recognises loopback, private-network and .local endpoints", () => {
    expect(isLocalEndpoint("http://localhost:11434/v1")).toBe(true);
    expect(isLocalEndpoint("http://127.0.0.1:1234/v1")).toBe(true);
    expect(isLocalEndpoint("http://127.2.3.4:8080/v1")).toBe(true);
    expect(isLocalEndpoint("http://192.168.1.40:1234/v1")).toBe(true);
    expect(isLocalEndpoint("http://10.0.0.5:8080/v1")).toBe(true);
    expect(isLocalEndpoint("http://172.20.1.2:8080/v1")).toBe(true);
    expect(isLocalEndpoint("http://workstation.local:11434/v1")).toBe(true);
    expect(isLocalEndpoint("https://api.openai.com/v1")).toBe(false);
    expect(isLocalEndpoint("http://172.40.0.1:8080/v1")).toBe(false);
    expect(isLocalEndpoint("not a url")).toBe(false);
  });

  it("appends the chat path and omits Authorization for a keyless local endpoint", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => okResponse("OK"));
    vi.stubGlobal("fetch", fetchMock);

    const reply = await callProvider(
      { kind: "openai", baseUrl: "http://127.0.0.1:8787/v1", model: "openai-fast", apiKey: null },
      request,
      { timeoutMs: 5000, providerName: "test", maxRetries: 0 },
    );

    expect(reply.text).toBe("OK");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8787/v1/chat/completions");
    const headers = (fetchMock.mock.calls[0]?.[1]?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });

  it("sends a bearer token when a key is configured", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => okResponse("OK"));
    vi.stubGlobal("fetch", fetchMock);

    await callProvider(
      { kind: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", apiKey: "test-key" },
      request,
      { timeoutMs: 5000, providerName: "test", maxRetries: 0 },
    );

    const headers = (fetchMock.mock.calls[0]?.[1]?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-key");
  });
});

describe("provider output limits", () => {
  it("turns finish_reason=length into a token-limit error instead of returning partial JSON", async () => {
    const fetchMock = vi.fn(async () =>
      rawResponse(
        200,
        JSON.stringify({
          choices: [{ message: { content: '{"analysis":' }, finish_reason: "length" }],
          usage: { prompt_tokens: 10, completion_tokens: 1500 },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      callProvider(
        { kind: "openai", baseUrl: "https://api.example/v1", model: "small", apiKey: "k" },
        { ...request, json: true, maxTokens: 4000 },
        { timeoutMs: 5000, providerName: "test", maxRetries: 0 },
      ),
    ).rejects.toMatchObject({ code: "token-limit" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not send response_format to Pollinations and caps its output", async () => {
    const fetchMock = vi.fn(async () => okResponse('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);

    await callProvider(
      {
        kind: "openai",
        baseUrl: "https://text.pollinations.ai/openai",
        model: "openai-fast",
        apiKey: "free",
      },
      { ...request, json: true, maxTokens: 4000 },
      { timeoutMs: 5000, providerName: "test", maxRetries: 0 },
    );

    const body = bodyOf(fetchMock);
    expect(body.response_format).toBeUndefined();
    expect(body.max_tokens).toBe(1500);
  });
});

describe("provider quota errors", () => {
  it("maps a Pollinations FREE_LIMIT 402 to a rate-limit error", async () => {
    const fetchMock = vi.fn(async () =>
      rawResponse(
        402,
        JSON.stringify({
          status: 402,
          success: false,
          error: {
            code: "FREE_LIMIT",
            message: "Free limit reached: 1 reply every 45 seconds per IP. Retry after 41s.",
          },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      callProvider(
        { kind: "openai", baseUrl: "https://text.pollinations.ai/openai", model: "openai-fast", apiKey: "free" },
        request,
        { timeoutMs: 5000, providerName: "test", maxRetries: 0 },
      ),
    ).rejects.toMatchObject({ code: "rate-limit", status: 402 });
  });
});

describe("provider compatibility retries", () => {
  it("retries without response_format when a provider rejects JSON mode", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        rawResponse(400, JSON.stringify({ error: { message: "response_format is not supported" } })),
      )
      .mockResolvedValueOnce(okResponse('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);

    const reply = await callProvider(
      { kind: "openai", baseUrl: "https://api.example/v1", model: "compatible", apiKey: "k" },
      { ...request, json: true },
      { timeoutMs: 5000, providerName: "test", maxRetries: 0 },
    );

    expect(reply.text).toBe('{"ok":true}');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bodyOf(fetchMock, 0).response_format).toEqual({ type: "json_object" });
    expect(bodyOf(fetchMock, 1).response_format).toBeUndefined();
  });

  it("switches max_tokens to max_completion_tokens when required", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        rawResponse(
          400,
          JSON.stringify({
            error: {
              message:
                "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.",
            },
          }),
        ),
      )
      .mockResolvedValueOnce(okResponse("OK"));
    vi.stubGlobal("fetch", fetchMock);

    await callProvider(
      { kind: "openai", baseUrl: "https://api.example/v1", model: "compatible-model", apiKey: "k" },
      { ...request, temperature: 0.5 },
      { timeoutMs: 5000, providerName: "test", maxRetries: 0 },
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bodyOf(fetchMock, 1).max_completion_tokens).toBe(8);
    expect(bodyOf(fetchMock, 1).max_tokens).toBeUndefined();
  });

  it("uses max_completion_tokens and omits temperature for reasoning models", async () => {
    const fetchMock = vi.fn(async () => okResponse("OK"));
    vi.stubGlobal("fetch", fetchMock);

    await callProvider(
      { kind: "openai", baseUrl: "https://api.example/v1", model: "o3-mini", apiKey: "k" },
      { ...request, temperature: 0.5 },
      { timeoutMs: 5000, providerName: "test", maxRetries: 0 },
    );

    const body = bodyOf(fetchMock);
    expect(body.max_completion_tokens).toBe(8);
    expect(body.max_tokens).toBeUndefined();
    expect(body.temperature).toBeUndefined();
  });
});

describe("native provider adapters", () => {
  it("sends Gemini JSON mode through generationConfig", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      rawResponse(
        200,
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "OK" }] }, finishReason: "STOP" }],
          usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 1 },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await callProvider(
      {
        kind: "gemini",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        model: "gemini-2.5-flash",
        apiKey: "gem",
      },
      { ...request, json: true },
      { timeoutMs: 5000, providerName: "test", maxRetries: 0 },
    );

    const body = bodyOf(fetchMock);
    expect((body.generationConfig as Record<string, unknown>).responseMimeType).toBe("application/json");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(":generateContent");
    // The key must travel in a header, not in the URL query string.
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain("key=");
    const headers = (fetchMock.mock.calls[0]?.[1]?.headers ?? {}) as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("gem");
  });

  it("turns Anthropic max_tokens stops into a token-limit error", async () => {
    const fetchMock = vi.fn(async () =>
      rawResponse(
        200,
        JSON.stringify({
          content: [{ type: "text", text: '{"a":' }],
          stop_reason: "max_tokens",
          usage: { input_tokens: 10, output_tokens: 100 },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      callProvider(
        { kind: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude", apiKey: "ant" },
        { ...request, maxTokens: 100 },
        { timeoutMs: 5000, providerName: "test", maxRetries: 0 },
      ),
    ).rejects.toMatchObject({ code: "token-limit" });
  });
});
