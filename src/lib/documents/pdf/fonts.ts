import { Font } from "@react-pdf/renderer";
import plexRegular from "@/assets/fonts/IBMPlexSansArabic-Regular.ttf?url";
import plexMedium from "@/assets/fonts/IBMPlexSansArabic-Medium.ttf?url";
import plexSemiBold from "@/assets/fonts/IBMPlexSansArabic-SemiBold.ttf?url";
import plexBold from "@/assets/fonts/IBMPlexSansArabic-Bold.ttf?url";
import amiriRegular from "@/assets/fonts/Amiri-Regular.ttf?url";
import amiriBold from "@/assets/fonts/Amiri-Bold.ttf?url";
import monoRegular from "@/assets/fonts/IBMPlexMono-Regular.ttf?url";
import monoSemiBold from "@/assets/fonts/IBMPlexMono-SemiBold.ttf?url";

export interface PdfFontSources {
  plexRegular: string;
  plexMedium: string;
  plexSemiBold: string;
  plexBold: string;
  amiriRegular: string;
  amiriBold: string;
  monoRegular: string;
  monoSemiBold: string;
}

export const PDF_FONT_SOURCES: PdfFontSources = {
  plexRegular,
  plexMedium,
  plexSemiBold,
  plexBold,
  amiriRegular,
  amiriBold,
  monoRegular,
  monoSemiBold,
};

let registeredSources: PdfFontSources | null = null;

/**
 * Register once per process. Sources can be overridden with filesystem paths in
 * Node (export verification tests) while the browser passes bundled asset URLs.
 */
export function registerPdfFonts(sources: Partial<PdfFontSources> = {}): void {
  const resolved = { ...PDF_FONT_SOURCES, ...sources };
  if (registeredSources === resolved) return;
  registeredSources = resolved;

  Font.register({
    family: "Plex",
    fonts: [
      { src: resolved.plexRegular, fontWeight: 400 },
      { src: resolved.plexMedium, fontWeight: 500 },
      { src: resolved.plexSemiBold, fontWeight: 600 },
      { src: resolved.plexBold, fontWeight: 700 },
    ],
  });
  Font.register({
    family: "Amiri",
    fonts: [
      { src: resolved.amiriRegular, fontWeight: 400 },
      { src: resolved.amiriBold, fontWeight: 700 },
    ],
  });
  Font.register({
    family: "PlexMono",
    fonts: [
      { src: resolved.monoRegular, fontWeight: 400 },
      { src: resolved.monoSemiBold, fontWeight: 600 },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]);
}

export interface FontChoice {
  family: string;
  boldWeight: 400 | 600 | 700;
  regularWeight: 400;
}

/**
 * Arabic must not fall back to the Latin mono font — it has no Arabic glyphs.
 * Serif and sans both cover Arabic in the bundled families.
 */
export function resolveFonts(style: { fontFamily: "sans" | "serif" | "mono" }, language: "en" | "ar"): FontChoice {
  if (style.fontFamily === "serif") return { family: "Amiri", boldWeight: 700, regularWeight: 400 };
  if (style.fontFamily === "mono" && language !== "ar") {
    return { family: "PlexMono", boldWeight: 600, regularWeight: 400 };
  }
  return { family: "Plex", boldWeight: 700, regularWeight: 400 };
}
