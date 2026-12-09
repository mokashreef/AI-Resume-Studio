# PDF import fixtures

Real PDFs used by `src/lib/import/extract.test.ts` to verify text extraction
end to end. They are committed so the tests run without a PDF generator.

| File                  | Encoding                                                        |
| --------------------- | --------------------------------------------------------------- |
| `arabic-logical.pdf`  | Amiri, Arabic base letters in logical order (Word/LaTeX style)   |
| `arabic-visual.pdf`   | Tahoma, presentation forms in visual order (system-font style)   |
| `mixed-text.pdf`      | Tahoma, Arabic paragraphs with Latin technology names            |
| `english-text.pdf`    | Arial, English-only resume                                       |
| `arabic-multipage.pdf`| Amiri, two pages                                                 |
| `arabic-scanned.pdf`  | Image-only page (no selectable text), used for the OCR message   |

Regenerate them with `node scripts/generate-pdf-fixtures.mjs` (requires Google
Chrome; the Arabic system-font fixtures use the Windows Tahoma font).
