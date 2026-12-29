# AI Resume Studio

**Local-first, AI-assisted resume and cover letter studio for job seekers —
Arabic and English.**

AI Resume Studio turns one source of truth — your career profile — into
truthful, job-tailored resumes and cover letters. Claims come from your own
profile; a validation layer flags anything it cannot trace back to it.

- **Private by design** — data stays in a local SQLite database; API keys live
  in the OS credential vault, never in the database, backups or exports.
- **Works offline** — a deterministic local engine scores job fit and tailors
  resumes with no AI provider and no network.
- **Provider-agnostic AI** — OpenAI-compatible endpoints, Anthropic, Gemini,
  free-tier presets (GitHub Models, OpenRouter, Groq, Mistral, Cerebras,
  Hugging Face, Pollinations) or local Ollama / LM Studio / llama.cpp, routed
  per task with visible provider/model provenance.
- **Import** existing CVs (PDF/DOCX/TXT/Markdown) with a review step before
  anything touches your profile; Arabic and bilingual headings supported.
- **Seven templates** (ATS Minimal, Modern Professional, Classic Corporate,
  Technical Developer, Executive, Creative Professional, Academic) with live
  PDF preview and English/Arabic RTL output.
- **Export** PDF, DOCX and plain text; JSON backup/restore; application
  tracker with per-job cover letters.

## Download

Windows x64 installers (NSIS `.exe` and MSI) are attached to each
[GitHub Release](https://github.com/mokashreef/AI-Resume-Studio/releases).
Binaries are currently unsigned, so Windows SmartScreen may warn — choose
**More info → Run anyway**, and only download from this repository. Scanned,
image-only PDFs need OCR, which is not built in yet.

## Tech stack

Tauri 2 (Rust) desktop shell · React 19 + TypeScript (strict) + Vite 7 +
Tailwind CSS 4 · Zustand · React Router 7 · SQLite (`rusqlite`; `sql.js` in
the browser preview) · `@react-pdf/renderer` · `docx` · Vitest.

## Run from source

```bash
npm install
npm run dev            # browser preview at http://localhost:1420
npm run desktop:dev    # Tauri dev shell (needs Rust + platform toolchain)
npm test               # unit and integration tests
```

See [`docs/`](docs/) for desktop build prerequisites and the AI provider
matrix.

## Author

Built by **mohammad abu kashreef**, founder of Code Elta6ur
(https://mohammad.code-elta6ur.com/).

## License

MIT — see [LICENSE](LICENSE).
