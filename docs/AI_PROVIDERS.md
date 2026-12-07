# AI providers

The studio talks to providers through one adapter (`src/lib/ai/http.ts`). Three
wire formats are supported:

| Kind | Wire format | Endpoint pattern |
| --- | --- | --- |
| `openai` | OpenAI chat completions | `<base>/chat/completions` |
| `anthropic` | Anthropic Messages API | `<base>/v1/messages` |
| `gemini` | Google `generateContent` | `<base>/models/<model>:generateContent` |

Anything that speaks the OpenAI chat-completions format works with the
`openai` kind — that includes every free and local option below. Pick a preset
in **Settings → AI settings → Add provider**, or enter the endpoint and model
manually.

## Presets

| Preset | Kind | Endpoint | Example model | Key |
| --- | --- | --- | --- | --- |
| Pollinations | `openai` | `https://text.pollinations.ai/openai` | `openai-fast` | Free API key (anonymous browser calls are blocked) |
| GitHub Models | `openai` | `https://models.github.ai/inference` | `openai/gpt-4o-mini` | GitHub token (`models:read`) |
| OpenRouter | `openai` | `https://openrouter.ai/api/v1` | `meta-llama/llama-3.3-70b-instruct:free` | OpenRouter key |
| Groq | `openai` | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | Groq key (free tier) |
| Mistral | `openai` | `https://api.mistral.ai/v1` | `mistral-small-latest` | Mistral key |
| Cerebras | `openai` | `https://api.cerebras.ai/v1` | `llama3.1-8b` | Cerebras key |
| Hugging Face | `openai` | `https://router.huggingface.co/v1` | `meta-llama/Llama-3.3-70B-Instruct` | HF token |
| OpenAI | `openai` | `https://api.openai.com/v1` | `gpt-4o-mini` | OpenAI key |
| Anthropic | `anthropic` | `https://api.anthropic.com` | `claude-sonnet-4-5` | Anthropic key |
| Google Gemini | `gemini` | `https://generativelanguage.googleapis.com/v1beta` | `gemini-2.5-flash` | Gemini key |
| Ollama | `openai` | `http://localhost:11434/v1` | `llama3.1` | Not required |
| LM Studio | `openai` | `http://localhost:1234/v1` | `local-model` | Not required |
| llama.cpp server | `openai` | `http://localhost:8080/v1` | `local-model` | Not required |

Endpoints on loopback addresses, private IPv4 ranges (`10/8`, `172.16/12`,
`192.168/16`) and `.local` hostnames are treated as local: the UI shows “No key
required”, connection tests and generation work without a stored secret, and
cloud data-sharing consent is not required. Anthropic and Gemini are always
treated as cloud providers, even if reached through a local proxy.

> **Pollinations note.** A server-side request to
> `https://text.pollinations.ai/openai/chat/completions` succeeds without a key,
> but requests from a browser origin (including the app) return HTTP 403
> `{"error":"Missing Turnstile token"}`. Use a free Pollinations API key, or a
> local relay you control. The anonymous tier allows one reply every 45 seconds
> per IP and caps completions at 1,500 tokens; the analysis stage budgets fit
> under that cap.

## Analysis modes and provenance

The Job Analyzer has two explicit modes:

- **Local** — deterministic keyword/evidence matching. No network requests and no
  data leaves the device. Available offline.
- **AI-powered** — sends the job description and relevant profile excerpts to the
  selected provider using the four-stage pipeline below. Cloud providers require
  data-sharing consent; loopback and private-network OpenAI-compatible servers
  do not, because the request never leaves the machine or local network. The
  result shows the real provider name, model and logical request count returned
  by the provider calls. If the provider fails, the UI reports the error and
  does **not** present a local result as AI.

The selected task provider is resolved in this order: explicit caller override →
`job-analysis` task preference → default provider. A model override per task is
respected. Additional providers are tried only when the user enables fallback.
If fallback includes a cloud provider, consent is required even when the primary
provider is local, because the same excerpts could be sent to that vendor.

Gemini keys are sent in the `x-goog-api-key` header instead of the URL query
string so they cannot leak through proxy or server access logs. Anthropic uses
`x-api-key`; OpenAI-compatible endpoints use `Authorization: Bearer`.

### Multi-stage analysis and request counts

| Stage | Output | Budget |
| --- | --- | --- |
| 1 | role facts + responsibilities | 700 tokens |
| 2 | required and preferred qualifications | 900 tokens |
| 3 | ATS keywords | 700 tokens |
| 4 | requirement-to-profile matching (chunked) | 1,100 tokens |

A normal successful analysis makes **4 logical provider requests**. A truncated or
malformed stage is retried once with a terser prompt. A rate-limited stage waits
for the provider’s `Retry after Ns` value (capped at 90 seconds) and retries once.
The UI reports logical stage calls; the browser network log can show more HTTP
attempts when the provider returns transient rate-limit or server errors.

### Provider diagnostics

**Settings → AI settings → Provider diagnostics** shows, for every saved provider:

- connection status and latency from the last test;
- provider name, selected model and endpoint;
- last checked time and last error;
- whether an API key is required/stored (never the key itself);
- JSON-mode support and effective output cap;
- which tasks currently route to that provider.

Diagnostics results are stored locally in the browser, are not included in
backups or exports, and are cleared by **Delete all local data**.

## Verification status

| Provider | Status |
| --- | --- |
| Pollinations | **Verified through a local relay** — four-stage AI job analysis completed in the browser UI (70/100) and returned real provider/model provenance. Direct browser-origin access is blocked by Cloudflare Turnstile; the anonymous tier allows one reply every 45 seconds per IP and caps completions at 1,500 tokens. |
| Ollama | **Endpoint reachable, model unsuitable** — `qwen2.5:0.5b` was tested and hit its 700-token limit while repeating text; it is not reliable for structured JSON. A larger instruct model was not available (download ~100 KB/s). |
| GitHub Models | Preset only — not exercised (no GitHub token available). |
| OpenRouter / Groq / Mistral / Cerebras / Hugging Face | Preset only — not exercised in this environment. |
| OpenAI | Preset only — not exercised with a valid key. |
| Anthropic / Gemini | Preset only — not exercised with a valid key. |

### Live end-to-end result

- **AI job analysis: passed** through the local Pollinations relay. The UI showed
  `Pollinations relay · openai-fast`, the final score and the real request count.
  Requirements and evidence were extracted, WMS was confirmed from the saved
  skill, ERP remained a gap, and the 5+ year requirement correctly remained
  missing when the dates showed 4.7 years.
- **AI resume generation: passed once**, then later Pollinations calls returned
  transient 502s. The app surfaced “provider returned a server error” and kept the
  previous result rather than fabricating a new one.
- **Local resume generation, editor, fact check, PDF/DOCX export and persistence:
  passed.** PDF was one page with embedded text; DOCX was a valid package; the
  saved application stayed linked to the saved resume after reload.
- **Import:** the local parser worked; an AI import attempt correctly fell back to
  local parsing and now reports the real provider error instead of claiming no
  provider is configured.

## Free-tier limits

- **Pollinations:** one reply every 45 seconds per IP; direct browser calls are
  blocked by Cloudflare Turnstile and need a key or a relay you control. The
  anonymous tier caps completions at 1,500 tokens. The analysis stage budgets are
  below that cap, and the pipeline waits for the retry-after value instead of
  immediately failing the whole analysis.
- Other free tiers have their own quotas. The studio reports rate-limit errors
  clearly and only retries a stage once after waiting.

## Browser preview and CORS

The frontend calls providers directly, so the provider must allow cross-origin
requests from the app origin (`http://localhost:1420` with the default Vite dev
server, `http://tauri.localhost` on Windows desktop). Pollinations, OpenAI and
Anthropic allow browser-origin requests. If a provider blocks them, the same
request may still work in the desktop app only if the provider allows that
origin; otherwise use a local model or a proxy you control.

## Security

- Keys live in the OS credential vault on desktop (`keyring`) and in
  `sessionStorage` in the browser preview. They are never written to SQLite,
  backups or exports.
- Only the text required for the task is sent: the job description and the
  relevant parts of the profile. Cloud providers require the consent checkbox in
  AI settings before any AI task runs; local and LAN model servers do not.
- Error messages are redacted before they reach the UI.
