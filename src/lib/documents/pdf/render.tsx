import { pdf } from "@react-pdf/renderer";
import type { DocumentProps } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import type { CoverLetter } from "@/types/application";
import type { ResumeBasics, ResumeDocument, ResumeStyle } from "@/types/resume";
import { ResumePdf } from "./ResumePdf";
import { CoverLetterPdf } from "./CoverLetterPdf";
import { registerPdfFonts } from "./fonts";

export async function renderResumePdf(document: ResumeDocument, style: ResumeStyle): Promise<Blob> {
  registerPdfFonts();
  return pdf(<ResumePdf document={document} style={style} />).toBlob();
}

export async function renderCoverLetterPdf(
  letter: CoverLetter,
  basics: ResumeBasics,
): Promise<Blob> {
  registerPdfFonts();
  return pdf(<CoverLetterPdf letter={letter} basics={basics} />).toBlob();
}

/** Render an arbitrary PDF document element (used by the preview pane). */
export async function renderPdfElement(element: ReactElement<DocumentProps>): Promise<Uint8Array> {
  registerPdfFonts();
  const blob = await pdf(element).toBlob();
  return new Uint8Array(await blob.arrayBuffer());
}
