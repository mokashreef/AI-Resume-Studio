import type { ImportedCvDraft } from "@/types/analysis";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

export interface ExtractedFile {
  text: string;
  fileType: ImportedCvDraft["fileType"];
  fileName: string;
}

export function detectFileType(file: File): ImportedCvDraft["fileType"] | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (name.endsWith(".docx") || file.type.includes("wordprocessingml")) return "docx";
  if (name.endsWith(".txt") || file.type === "text/plain") return "txt";
  return null;
}

async function extractPdf(buffer: ArrayBuffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const document = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  }).promise;

  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    let pageText = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = item.transform[5] as number;
      if (lastY !== null && Math.abs(y - lastY) > 4) pageText += "\n";
      else if (pageText && !pageText.endsWith(" ") && !pageText.endsWith("\n")) pageText += " ";
      pageText += item.str;
      lastY = y;
    }
    pages.push(pageText.replace(/[ \t]+\n/g, "\n").trim());
  }
  await document.destroy();
  return pages.filter(Boolean).join("\n\n");
}

async function extractDocx(buffer: ArrayBuffer): Promise<string> {
  const mammoth = await import("mammoth");
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });
  return result.value.replace(/\n{3,}/g, "\n\n").trim();
}

export async function extractFileText(file: File): Promise<ExtractedFile> {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error("FILE_TOO_LARGE");
  }
  const fileType = detectFileType(file);
  if (!fileType) throw new Error("UNSUPPORTED_TYPE");

  const buffer = await file.arrayBuffer();
  let text = "";
  if (fileType === "pdf") text = await extractPdf(buffer);
  else if (fileType === "docx") text = await extractDocx(buffer);
  else text = new TextDecoder("utf-8").decode(buffer);

  if (fileType === "pdf" && text.replace(/\s/g, "").length < 40) {
    throw new Error("SCANNED_PDF");
  }
  if (!text.trim()) throw new Error("EMPTY_DOCUMENT");

  return { text: text.trim(), fileType, fileName: file.name };
}
