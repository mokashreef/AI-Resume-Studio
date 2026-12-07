import type { CoverLetter } from "@/types/application";
import type { ResumeBasics, ResumeDocument, ResumeStyle } from "@/types/resume";
import { slugify } from "@/lib/utils";
import { buildResumeDocx, buildCoverLetterDocx } from "./docx";
import { buildResumeTxt, buildCoverLetterTxt } from "./txt";
import { renderCoverLetterPdf, renderResumePdf } from "./pdf/render";

export type ExportFormat = "pdf" | "docx" | "txt";
export type ExportKind = "resume" | "cover-letter";

export const EXPORT_MIME: Record<ExportFormat, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain;charset=utf-8",
};

export function exportFileName(input: {
  kind: ExportKind;
  fullName: string;
  targetRole?: string;
  company?: string;
  language?: "en" | "ar";
}): string {
  const person = slugify(input.fullName, "candidate");
  const target = slugify([input.company, input.targetRole].filter(Boolean).join("-"), input.kind === "resume" ? "resume" : "cover-letter");
  return `${person}-${target}`;
}

export async function buildExportBlob(input: {
  kind: "resume";
  document: ResumeDocument;
  style: ResumeStyle;
  format: ExportFormat;
}): Promise<Blob> {
  if (input.format === "pdf") return renderResumePdf(input.document, input.style);
  if (input.format === "docx") return buildResumeDocx(input.document, input.style);
  return new Blob([buildResumeTxt(input.document)], { type: EXPORT_MIME.txt });
}

export async function buildLetterExportBlob(input: {
  letter: CoverLetter;
  basics: ResumeBasics;
  format: ExportFormat;
}): Promise<Blob> {
  if (input.format === "pdf") return renderCoverLetterPdf(input.letter, input.basics);
  if (input.format === "docx") return buildCoverLetterDocx(input.letter, input.basics);
  return new Blob([buildCoverLetterTxt(input.letter, input.basics)], { type: EXPORT_MIME.txt });
}

/**
 * Save through the native dialog in the desktop app, or a browser download when
 * running the Vite preview. Returns the saved path, or null if the user cancels.
 */
export async function saveBlob(blob: Blob, baseName: string, format: ExportFormat): Promise<string | null> {
  const fileName = `${baseName}.${format}`;
  const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  if (!isDesktop) {
    const { downloadBlob } = await import("@/lib/utils");
    downloadBlob(blob, fileName);
    return "download";
  }
  const { save } = await import("@tauri-apps/plugin-dialog");
  const path = await save({
    title: fileName,
    defaultPath: fileName,
    filters: [{ name: format.toUpperCase(), extensions: [format] }],
  });
  if (!path) return null;
  const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("write_export_file", { path, bytes });
  return path;
}

export async function saveTextFile(content: string, baseName: string, extension: "json"): Promise<string | null> {
  const fileName = `${baseName}.${extension}`;
  const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  if (!isDesktop) {
    const { downloadBlob } = await import("@/lib/utils");
    downloadBlob(new Blob([content], { type: "application/json" }), fileName);
    return "download";
  }
  const { save } = await import("@tauri-apps/plugin-dialog");
  const path = await save({
    title: fileName,
    defaultPath: fileName,
    filters: [{ name: "JSON backup", extensions: ["json"] }],
  });
  if (!path) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("write_export_file", { path, bytes: Array.from(new TextEncoder().encode(content)) });
  return path;
}
