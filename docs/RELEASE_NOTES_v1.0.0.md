# AI Resume Studio v1.0.0

A local-first, AI-assisted resume and cover letter studio for the desktop.

## Highlights

- **Truthful by design.** Every generated document is built from your own career
  profile, and a validation layer flags any statement it cannot trace back to
  the profile so you can review it before exporting.
- **Private by design.** No accounts, no telemetry, no analytics. Data lives in a
  local SQLite database; API keys live in the OS credential vault. Nothing leaves
  your device except the text you send on an explicit AI call.
- **Works offline.** A deterministic local engine can analyse a job description,
  tailor a resume by selection and ordering, and export without any AI provider.
- **Provider-agnostic AI.** OpenAI-compatible endpoints, Anthropic, Google Gemini
  and local models (Ollama, LM Studio, llama.cpp) with your own key. One-click
  presets cover free and community providers (GitHub Models, OpenRouter free
  models, Groq, Mistral, Cerebras, Hugging Face, Pollinations).
- **Seven resume templates** with live preview, custom instructions, and PDF
  (vector, embedded fonts), DOCX and TXT export.
- **Full English and Arabic UI** with LTR/RTL layout and Arabic document export.
- **Application tracker, cover letters**, backup/restore, and delete-all-data.

## Desktop installers

- Windows: `.msi` and NSIS `*-setup.exe`
- macOS: universal `.dmg` (Apple silicon + Intel)
- Linux: `.deb` and `.AppImage`

Builds are produced by the `Desktop Release` workflow on a `v*` tag. macOS and
Windows builds are unsigned; expect the OS SmartScreen/Gatekeeper warning until
signing certificates are configured.

## First-run notes

- On Windows the database is created at
  `%APPDATA%\ai.resume.studio\ai-resume-studio.sqlite`.
- AI features are optional. Without a provider the studio runs fully locally.
- Backups are plain JSON and never contain API keys.

## Verification status

- Frontend: strict type check, unit/integration tests (91 across 14 files) and
  the production build pass. `npm run verify:exports` passes.
- Browser preview: full flows smoke-tested (profile, import, local and AI
  analysis, resume generation, validation, PDF/DOCX export, application save,
  backup/restore, delete-all, EN/AR, light/dark).
- Desktop: the Tauri shell is implemented against the real backend, but no
  installer could be compiled or smoke-tested in this environment because the
  Rust standard toolchain manifest is incomplete and MSVC build tools are
  absent. See `docs/DESKTOP.md`.
- AI analysis: exercised through the four-stage pipeline against a live
  OpenAI-compatible model via a local development relay; the UI records the real
  provider, model and request count, and never labels a local result as AI.
- Other providers (Anthropic, Gemini, OpenAI, GitHub Models, OpenRouter, Groq,
  Mistral, Cerebras, Hugging Face) were **not** verified with valid credentials.
  Free-tier rate limits and the exact tested matrix are in
  `docs/AI_PROVIDERS.md`.

## License

MIT.
