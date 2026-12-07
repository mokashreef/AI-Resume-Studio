import type { TranslationKey } from "@/lib/i18n";

type Translate = (key: TranslationKey, vars?: Record<string, string | number>) => string;

/** Consistent, localized error text for import/export/generation UI. */
export function importError(error: unknown, t: Translate): string {
  const code = error instanceof Error ? error.message : String(error);
  if (code === "FILE_TOO_LARGE") return t("import.fileTooLarge");
  if (code === "UNSUPPORTED_TYPE") return t("import.unsupported");
  if (code === "SCANNED_PDF") return t("import.scannedPdf");
  if (code === "EMPTY_DOCUMENT") return t("import.failed");
  return error instanceof Error && error.message ? error.message : t("import.failed");
}

export function exportError(error: unknown, t: Translate): string {
  return error instanceof Error && error.message ? error.message : t("export.failed");
}

export function generationError(error: unknown, t: Translate): string {
  return error instanceof Error && error.message ? error.message : t("common.error");
}
