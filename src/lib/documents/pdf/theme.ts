import type { ResumeLanguage, ResumeStyle } from "@/types/resume";
import { resolveFonts } from "./fonts";

export interface PdfTokens {
  rtl: boolean;
  language: ResumeLanguage;
  family: string;
  bolder: 400 | 600 | 700;
  accent: string;
  text: string;
  muted: string;
  line: string;
  body: number;
  small: number;
  tiny: number;
  heading: number;
  name: number;
  title: number;
  gap: number;
  sectionGap: number;
  margin: number;
  lineHeight: number;
  density: "compact" | "balanced" | "airy";
  upper: boolean;
  headingStyle: ResumeStyle["headingStyle"];
}

/** Convert millimetres to PDF points (72 dpi). */
export const mm = (value: number): number => (value * 72) / 25.4;

export function makeTokens(style: ResumeStyle, language: ResumeLanguage): PdfTokens {
  const fonts = resolveFonts(style, language);
  const densityScale = style.density === "compact" ? 0.86 : style.density === "airy" ? 1.18 : 1;
  return {
    rtl: language === "ar",
    language,
    family: fonts.family,
    bolder: fonts.boldWeight,
    accent: style.accentColor || "#1d5c4a",
    text: style.textColor || "#1b1f1d",
    muted: "#5f6763",
    line: "#d6d2c8",
    body: style.fontSize,
    small: Math.max(7, style.fontSize - 1.4),
    tiny: Math.max(6.2, style.fontSize - 2.2),
    heading: Math.round((style.fontSize + 1.5) * 10) / 10,
    name: Math.round(style.fontSize * 2.5 * 10) / 10,
    title: Math.round((style.fontSize + 0.8) * 10) / 10,
    gap: Math.round(style.sectionGap * densityScale * 0.55 * 10) / 10,
    sectionGap: Math.round(style.sectionGap * densityScale * 10) / 10,
    margin: mm(style.pageMargin),
    lineHeight: style.lineHeight,
    density: style.density,
    upper: style.headingCase === "upper",
    headingStyle: style.headingStyle,
  };
}

/** Locale-aware (but deterministic) month-year formatting for dates. */
export function pdfMonth(value: string, language: ResumeLanguage, fallback: string): string {
  if (!value) return fallback;
  const match = /^(\d{4})-(\d{2})/.exec(value);
  if (!match) return value;
  const monthNumber = Number(match[2]);
  // Date.UTC silently rolls 2026-13 into Jan 2027 and 2026-00 into Dec
  // 2025; an exported resume must show the stored value, not invent a
  // different month (same guard as formatMonth in lib/utils).
  if (monthNumber < 1 || monthNumber > 12) return value;
  const date = new Date(Date.UTC(Number(match[1]), monthNumber - 1, 1));
  return new Intl.DateTimeFormat(language === "ar" ? "ar-u-nu-latn" : "en", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function pdfRange(
  start: string,
  end: string,
  current: boolean,
  language: ResumeLanguage,
  present: string,
): string {
  const from = pdfMonth(start, language, "");
  const to = current ? present : pdfMonth(end, language, "");
  if (!from && !to) return "";
  if (!to) return from;
  return `${from} — ${to}`;
}
