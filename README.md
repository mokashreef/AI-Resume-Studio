# AI Resume Studio

[![Latest release](https://img.shields.io/github/v/release/mokashreef/AI-Resume-Studio?label=download&style=flat-square)](https://github.com/mokashreef/AI-Resume-Studio/releases/latest)

**Local-first, AI-assisted resume and cover letter studio for job seekers.**

AI Resume Studio turns a single source of truth — your career profile — into
truthful, job-tailored resumes, cover letters, and exports.

- **Private by design.** Your data stays on your device except on explicit AI calls.
- **Truthful by design.** Claims come from your own profile, and a validation layer flags anything it cannot trace back to the profile.
- **Works offline.** A deterministic local engine provides analysis and generation when no AI provider is configured.
- **Provider-agnostic.** Use a free cloud tier, a paid API, or a model running on your own machine.

## Download

[**Download the latest release →**](https://github.com/mokashreef/AI-Resume-Studio/releases/latest)

Installers are attached to each [GitHub Release](https://github.com/mokashreef/AI-Resume-Studio/releases) (Windows x64 NSIS .exe and MSI, plus macOS and Linux packages when produced by the release workflow).

Run the Windows installer, then launch **AI Resume Studio** from the Start menu.

Windows binaries are currently unsigned unless a code-signing certificate is
configured for the release build, so Windows SmartScreen may show a warning.
Choose **More info → Run anyway**, and only download installers from this
official GitHub repository.

## Features

### Profile & intake
- Structured career profile: personal info, summary, experience, education, certifications, skills, projects, languages.
- **Import** existing CVs (PDF/DOCX/TXT/Markdown) through local parsing (`mammoth`/`pdfjs`) or AI-assisted extraction.
- Review every extracted item before it touches the profile.

### AI layer
- OpenAI-compatible chat completions, Anthropic, Google Gemini, and local endpoints (Ollama, LM Studio, llama.cpp server).
- One-click presets for free and community providers: GitHub Models, OpenRouter free models, Groq, Mistral, Cerebras, Hugging Face and Pollinations, plus local presets that need no key.
- **Task routing:** choose a provider and optional model per task (CV extraction, job analysis, resume generation, cover letter). Fallback to another provider is opt-in.
- **Explicit analysis modes:** *AI-powered* (four small structured stages with real provider/model provenance) or *Local* (deterministic, offline, no network requests). Provider failures are reported; local results are never shown as AI.
- **Consent that matches the route:** cloud providers require data-sharing consent. Loopback and private-network model servers do not, because the data never leaves your machine or local network.
- **Provider diagnostics:** connection status, latency, endpoint, model, key requirement, JSON-mode support, output cap and last error. Keys are never displayed.
- API keys live in the OS credential vault (Rust `keyring`) in the desktop app, or in `sessionStorage` for the browser preview. They are never written to SQLite, backups, or exports.

### Local analysis & generation (no AI required)
- Deterministic offline job matching: score, strengths, missing requirements, keyword highlights.
- Deterministic offline resume tailoring: picks relevant experience, projects, and skills from your profile.

### Resume editor
- Seven distinct templates (ATS Minimal, Modern Professional, Classic Corporate, Technical Developer, Executive, Creative Professional, Academic).
- Live PDF preview, formatting controls, and English/Arabic output.

### Export
- PDF via `@react-pdf/renderer` (embedded fonts, RTL support, margins, page breaks).
- DOCX via `docx` (RTL paragraphs/runs and tab stops for date alignment).
- Plain text.
- JSON backup / restore / delete-all-data flows.

### Application tracker & cover letters
- Track applications, statuses, and job descriptions.
- Generate tailored cover letters per application and export PDF/DOCX/TXT.

### Interface
- Full English / Arabic UI with RTL layout and font support.
- Light / dark themes.

## Screenshots

No product screenshots are committed yet; they will be added when available
rather than using mock-ups. To see the current UI:

```bash
npm install
npm run dev
```

Then open <http://localhost:1420>.

## Tech stack

| Concern | Choice |
| --- | --- |
| Desktop shell | Tauri 2 (Rust) |
| Frontend | React 19, TypeScript (strict), Vite 7, Tailwind CSS 4 |
| State | Zustand |
| Routing | React Router 7 (hash) |
| Local DB | SQLite (`rusqlite` on desktop; `sql.js` WASM + IndexedDB in the browser preview) |
| AI | Provider adapters (OpenAI-compatible, Anthropic, Gemini, local) with secret redaction |
| PDF | `@react-pdf/renderer` |
| DOCX | `docx` |
| Tests | Vitest + Testing Library |

## Getting started

### Prerequisites

- Node.js 22+ (Node 20.19+ also works with Vite 7)
- npm 10+

Desktop builds also need:

- Rust stable through [rustup](https://rustup.rs/)
- The platform toolchain described in [docs/DESKTOP.md](docs/DESKTOP.md)
- On Windows: Visual Studio Build Tools 2022 (Desktop development with C++) and the WebView2 runtime

### Install & run

```bash
npm install
npm run dev        # browser preview at http://localhost:1420
```

### Desktop

```bash
npm run desktop:dev   # Tauri dev shell
npm run desktop:build # Tauri production bundle for the host platform
```

The desktop backend in `src-tauri/` provides the SQLite layer, credential-vault
commands, and file-export commands used by the frontend. See
[docs/DESKTOP.md](docs/DESKTOP.md) for prerequisites, bundle locations, and the
release process.

### Verify

```bash
npm run typecheck     # strict TypeScript check
npm test              # unit and integration tests
npm run build         # production frontend build
npm run verify:exports
```

## AI provider configuration

Open **Settings → AI settings**, add a provider, and test the connection.

- **Cloud:** paste an API key. The provider is stored in SQLite; the key goes to
  the OS credential vault (desktop) or this tab's session storage (browser preview).
- **Local:** pick Ollama, LM Studio, or llama.cpp, or enter any
  OpenAI-compatible endpoint (`http://localhost:…/v1`). No key or cloud consent is
  required.
- **Routing:** choose a provider and optional model per task. Leave the model
  blank to use the provider's model.
- **Fallback:** off by default. When enabled, a failed task may be retried with
  the next configured provider, which can send the same excerpts to that vendor.

A successful AI job analysis normally makes **four logical provider requests**
(role facts, qualifications, keywords, requirement matching). The result records
the provider, model, request count, and whether fallback was used, taken from the
actual responses.

Provider compatibility, free-tier limits, and the tested-provider matrix are in
[docs/AI_PROVIDERS.md](docs/AI_PROVIDERS.md).

### Local AI quick start

**Ollama**

```bash
ollama pull llama3.1
# endpoint: http://localhost:11434/v1   model: llama3.1
```

**LM Studio**

Start the local server, then use endpoint `http://localhost:1234/v1` and the
model name shown in LM Studio.

**llama.cpp**

```bash
llama-server -m path/to/model.gguf --port 8080
# endpoint: http://localhost:8080/v1
```

Use a model that follows JSON instructions; very small models can truncate or
repeat output and are not reliable for structured analysis.

## Privacy & security

- No accounts, telemetry, analytics, or tracking.
- Data is stored in a local SQLite database on this device.
- API keys are stored in the OS credential vault on desktop and are never
  written to SQLite, backups, logs, or exports. Browser preview keys exist only
  for the current tab and are cleared when that session ends.
- Data leaves the app only when you explicitly run an AI task. The request
  contains only the text needed for that task and the relevant profile excerpts.
- Cloud providers require explicit data-sharing consent; loopback/LAN model
  servers do not.
- Delete-all-data removes profiles, resumes, applications, letters, settings,
  stored keys, and provider diagnostics.
- Backups are plain JSON and contain no API keys.

See [SECURITY.md](SECURITY.md) for reporting vulnerabilities.

## Supported export formats

| Format | Resume | Cover letter |
| --- | --- | --- |
| PDF | Yes | Yes |
| DOCX | Yes | Yes |
| TXT | Yes | Yes |
| JSON backup | Whole local database | Whole local database |

## Current limitations

- **Release platform coverage.** v1.0.0 published Windows x64 installers (NSIS
  and MSI). The desktop release workflow also builds macOS and Linux packages;
  check the GitHub Release assets for what is available in each release.
- **Scanned PDFs require OCR.** Importing an image-only/scanned PDF reports that
  OCR is required instead of returning empty or corrupted text.
- **Tested AI providers:** Pollinations was exercised through a local relay;
  Ollama's endpoint was reachable but only an unsuitable 0.5B model was
  available. GitHub Models, OpenRouter, Groq, Mistral, Cerebras, Hugging Face,
  OpenAI, Anthropic, and Gemini were not verified with valid credentials. See
  [docs/AI_PROVIDERS.md](docs/AI_PROVIDERS.md) for the exact matrix.
- **Temporary relay not shipped.** The local relay used for live Pollinations
  testing is a development tool only and is not part of the app or its
  dependencies.
- **Free tiers are rate-limited.** The app reports quota errors and retries a
  stage once after the provider's retry delay; it does not bypass quotas.
- **No code signing configured.** Windows and macOS artifacts are unsigned
  until signing certificates are configured; the release workflow supports
  optional Windows Authenticode signing when secrets are present.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). By participating you agree to the
[Code of Conduct](CODE_OF_CONDUCT.md).

## License

MIT — see [LICENSE](LICENSE).
