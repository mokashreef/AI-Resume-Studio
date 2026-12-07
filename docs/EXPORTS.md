# Export and document verification

Three export formats are produced from the same `ResumeDocument` model:

| Format | Builder | Notes |
| --- | --- | --- |
| PDF | `src/lib/documents/pdf/` (`@react-pdf/renderer`) | Vector text, embedded fonts, RTL support, page breaks |
| DOCX | `src/lib/documents/docx.ts` (`docx`) | Editable Word document with matching styles, RTL runs, tab-stopped dates |
| TXT | `src/lib/documents/txt.ts` | Plain text, one section block per heading |

File naming is centralized in `exportFileName()` (`src/lib/documents/export.ts`)
and slugifies name, company and target role.

## Automated checks

```bash
npm run verify:exports   # document + export unit suites
npm run test             # full vitest suite (includes verify:exports cases)
```

The suites cover plain-text output, DOCX structure, file naming and error
handling.

## Browser-preview end-to-end check

Run against a real profile and a real job description with the local tailoring
engine (no AI provider required):

1. Create the resume, save it to the library, open the editor.
2. Run **Check facts**; the validation panel reports any unsupported statement.
3. Export PDF and DOCX through the export dialog.

Last recorded run (Windows, browser preview):

- PDF: 20,497 bytes, `%PDF` header, 1 page, embedded font data, extracted text
  contained the candidate name, employer, a responsibility bullet and a skill.
- DOCX: 11,592 bytes, valid ZIP container with `word/document.xml`,
  `word/styles.xml` and font tables; document text contained the same facts.

## Desktop export path

On desktop the document is written by the Rust command `write_export_file`
(`std::fs::write`) to the path returned by the native save dialog
(`tauri-plugin-dialog`). The webview never receives filesystem permissions for
arbitrary paths. This native path requires a compiled desktop build and is part
of the manual install test in `docs/DESKTOP.md`.
