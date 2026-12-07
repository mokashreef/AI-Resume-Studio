# Contributing to AI Resume Studio

Thanks for your interest in contributing!

## Ground rules

1. **No fabricated content.** The product must never invent facts, credentials, metrics, or employers. Keep it that way in code, tests, and docs.
2. **Local-first.** New persistence features must keep the same transport-agnostic DB client and migration path.
3. **Strict TypeScript.** The repo runs `tsc -b` in strict mode with `noUnusedLocals`, `noUnusedParameters`, and `noUncheckedIndexedAccess`. PRs must typecheck.
4. **No telemetry.** No analytics, no crash reporting SDKs, no network calls outside the AI provider layer.

## Getting started

```bash
npm install
npm run dev
```

Before opening a PR:

```bash
npm run typecheck
npm run test
npm run build
```

## Code style

- TypeScript only; keep shared logic in `src/lib/`.
- UI text lives in i18n dictionaries (`src/lib/i18n/`); add both EN and AR keys.
- Design tokens live in `src/styles/globals.css` via Tailwind v4 `@theme`.
- Features are organized under `src/features/<name>/`.

## Commit messages

Use concise imperative subject lines, e.g. `Add rtl date formatting for Arabic resumes`.

## Pull requests

- Describe the user-visible behavior change.
- Include screenshots for UI changes.
- Keep PRs focused; split unrelated refactors.

## Reporting bugs

Open a GitHub issue using the bug report template, including steps, expected/actual behavior, and environment info (OS, app version, whether desktop or browser preview).
