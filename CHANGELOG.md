# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-12-09

First release of AI Resume Studio: a local-first, AI-assisted resume and cover
letter studio.

### Added

- Structured career profile with personal details, summary, experience,
  education, certifications, skills, projects and languages.
- CV import from PDF, DOCX, TXT and Markdown with local parsing and a review
  step before anything is written to the profile.
- Arabic PDF extraction now rebuilds lines from glyph positions and advances,
  preserving word order, mixed Arabic/Latin content, numbers, dates, e-mail
  addresses and phone numbers. Image-only PDFs report that OCR is required
  instead of returning empty text.
- AI provider support for OpenAI-compatible endpoints, Anthropic and Google
  Gemini, plus local model servers (Ollama, LM Studio, llama.cpp).
- One-click presets for GitHub Models, OpenRouter free models, Groq, Mistral,
  Cerebras, Hugging Face and Pollinations.
- Per-task provider and model routing (CV extraction, job analysis, resume
  generation, cover letter) with opt-in provider fallback.
- Explicit Job Analyzer modes: **AI-powered** with a four-stage structured
  pipeline and real provider/model provenance, and **Local** deterministic
  matching that never touches the network.
- Provider diagnostics: connection status, latency, endpoint, model, key
  requirement, JSON-mode support, output cap and last error.
- Deterministic offline job matching and resume tailoring.
- Seven resume templates with live PDF preview, custom instructions, and
  English/Arabic output.
- PDF export (vector, embedded fonts, RTL), DOCX export (RTL-aware), plain-text
  export, and JSON backup/restore/delete-all.
- Application tracker and cover letter generation with PDF/DOCX/TXT export.
- Full English/Arabic interface with RTL layout, light and dark themes.
- Automatic validation that flags statements not traceable to the profile.

### Security

- API keys are stored in the OS credential vault on desktop (Rust `keyring`) and
  in `sessionStorage` in the browser preview. Keys are never written to SQLite,
  backups, logs or exports.
- Gemini keys travel in the `x-goog-api-key` header rather than the URL query
  string.
- Cloud providers require explicit data-sharing consent. Loopback and
  private-network OpenAI-compatible servers are treated as local and do not
  require it; provider fallback to a cloud provider still requires consent.
- Delete-all-data clears profiles, documents, settings, stored keys and provider
  diagnostics.

### Known limitations

- Windows x64 installers (NSIS and MSI) are published on GitHub Releases. They
  are unsigned, so Windows SmartScreen may warn. Linux and macOS packages are
  not published yet.
- Scanned/image-only PDFs require OCR and are not extracted automatically; the
  importer reports this instead of returning empty or corrupted text.
- Only Pollinations was exercised end to end through a local relay. Ollama was
  reachable but only an unsuitable 0.5B model was available. Other providers
  were not verified with valid credentials. See `docs/AI_PROVIDERS.md`.
- Free tiers are rate-limited; the app reports quota errors rather than
  bypassing them.
- Desktop artifacts are unsigned until signing certificates are configured.
