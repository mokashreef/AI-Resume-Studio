# Architecture overview

AI Resume Studio is a local-first desktop application. The frontend talks to the
storage layer through a single transport-agnostic client, which keeps the browser
preview and the Tauri desktop backend behaviorally identical.

## Layered design

```
src/
  app/            Shell, sidebar, topbar, providers, router
  features/       Feature modules (dashboard, profile, import, analyzer,
                  generator, editor, templates, cover letters, applications,
                  settings, shared)
  lib/
    db/           Transport-agnostic DB client + schema + migrations +
                  repositories (SQL statements)
    ai/           Provider adapters (OpenAI-compatible, Anthropic, Gemini, local)
    local/        Deterministic offline engines (analysis, generation, text utils)
    resume/       Document building, validation, templates metadata
    documents/    Export builders (PDF, DOCX, TXT, backup, file save)
    security/     Secret redaction helpers
    i18n/         EN/AR dictionaries + provider
    store/        Zustand stores (ui, toasts, profile, aiStatus)
  types/          Shared domain types (strict, no runtime code)
  styles/         Tailwind v4 theme tokens
  assets/         Bundled fonts
  components/     Reusable UI primitives
```

## Data flow

1. **Bootstrap**: open DB → run migrations → restore theme/language → load default profile.
2. **Reads/writes**: feature repositories call the transport-agnostic DB client
   (`src/lib/db/client.ts`), which routes to:
   - Tauri commands (`db_select`, `db_execute`, `db_batch`, `secret_*`, `write_export_file`) on desktop, or
   - `sql.js` (WASM) + IndexedDB persistence in the browser preview.
3. **Migrations**: versioned migrations live in `src/lib/db/schema.ts`; current schema version 2.
4. **Backups**: JSON export includes all tables except secrets; restore replaces data; delete-all removes rows.

## AI flow

- UI gathers a job description + profile snapshot (consent-gated for cloud providers).
- Provider adapter returns structured completion; response is merged onto a
  profile-derived skeleton so no fact is invented.
- Every generated resume runs the validation layer, which flags statements it
  cannot trace back to the profile and surfaces them in the result panel and the
  editor. Export is not blocked; the warning is advisory by design.

## Export flow

`ExportDialog` → `run` → `buildExportBlob` / `buildLetterExportBlob` → `saveBlob` /
`saveTextFile` → toast. Desktop writes via `write_export_file`; browser uses an
object URL download.

## Offline determinism

- `src/lib/local/analyze.ts` — keyword/phrase matching, score, strengths, missing.
- `src/lib/local/generate.ts` (resume) and `src/lib/resume/build.ts` — deterministic
  selection/ranking, formatting only.

## Adding features

1. Add types under `src/types/`.
2. Add repository statements under `src/lib/db/`.
3. Add feature UI under `src/features/<name>/`.
4. Add i18n keys in both EN and AR.
5. Add tests under `src/**/*.test.ts`.
6. Typecheck, test, build.
