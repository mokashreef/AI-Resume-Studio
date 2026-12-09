import type { ImportedCvDraft } from "@/types/analysis";
import {
  buildPageText,
  detectDocumentRtl,
  extractItemsFromOperatorList,
  type PdfTextItem,
} from "@/lib/import/pdfText";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

/** Below this many non-space characters a PDF is treated as unreadable. */
const MIN_PDF_TEXT_CHARS = 40;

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
  // The Vite asset URL is only meaningful inside a browser/webview.
  if (typeof window !== "undefined") pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const document = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  }).promise;

  try {
    const pages: PdfTextItem[][] = [];
    let firstPageHasImages = false;

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      // The operator list preserves visual glyph order; getTextContent() runs
      // a bidi transform that corrupts Arabic. See pdfText.ts.
      const operators = await page.getOperatorList();
      const extracted = extractItemsFromOperatorList(operators, pdfjs.OPS);
      pages.push(extracted.items);
      if (pageNumber === 1) firstPageHasImages = extracted.hasImages;
    }

    const documentRtl = detectDocumentRtl(pages.flat());
    const text = pages
      .map((items) => buildPageText(items, { documentRtl }))
      .join("\n\n")
      .trim();
    if (text.replace(/\s/g, "").length >= MIN_PDF_TEXT_CHARS) return text;

    // Almost no selectable text: distinguish a scan from an empty document by
    // checking whether the page actually paints an image.
    throw new Error(firstPageHasImages ? "SCANNED_PDF" : "EMPTY_DOCUMENT");
  } finally {
    await document.destroy();
  }
}

async function extractDocx(buffer: ArrayBuffer): Promise<string> {
  const mammoth = await import("mammoth");
  // The browser build reads `arrayBuffer`; the Node build reads `buffer`. Pass
  // both so extraction works in the webview and in Node tests.
  const options = { arrayBuffer: buffer, buffer } as unknown as Parameters<
    typeof mammoth.extractRawText
  >[0];
  const result = await mammoth.extractRawText(options);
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

  if (!text.trim()) throw new Error("EMPTY_DOCUMENT");

  return { text: text.trim(), fileType, fileName: file.name };
}
