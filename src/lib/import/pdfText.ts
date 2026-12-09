/**
 * Rebuilds readable text from pdf.js text items.
 *
 * pdf.js reports one item per internal text run, so a single visual line often
 * arrives as many items ordered left to right. Arabic PDFs add three problems:
 *
 * 1. RTL lines are reported in visual (left-to-right) order, so the runs must
 *    be re-ordered by the direction of the line.
 * 2. Some producers encode Arabic as presentation forms (U+FB50–U+FEFC) in
 *    visual order, others as base letters in logical order.
 * 3. Producers mirror bracket glyphs for RTL display, detach combining marks
 *    into their own runs, and emit NUL placeholders for unmapped ligatures.
 *
 * This module fixes those artefacts without reversing text blindly: only runs
 * that actually contain presentation forms are reversed, and bracket mirroring
 * is limited to brackets that touch Arabic letters.
 */

/** The subset of a pdf.js text item that this module needs. */
export interface PdfTextItem {
  str: string;
  width?: number;
  height?: number;
  /** Six-number text matrix; indexes 4 and 5 hold the device x/y position. */
  transform: number[];
}

interface TextRun {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const ARABIC_CHAR = /[\u0590-\u05ff\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/;
const LATIN_CHAR = /[A-Za-z\u00c0-\u024f]/;
const PRESENTATION_FORM = /[\ufb50-\ufdff\ufe70-\ufefc]/;
/** Runs that only carry combining marks (and spaces) belong to another run. */
const COMBINING_MARKS_ONLY = /^[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed ]+$/;
/** Formatting controls and unmapped-glyph placeholders that carry no text. */
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** Persian/Urdu letter variants that fonts use for the same Arabic letters. */
const LETTER_VARIANTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\u06cc/g, "\u064a"], // Farsi yeh -> Arabic yeh
  [/\u06a9/g, "\u0643"], // Keheh -> Arabic kaf
  [/\u06be/g, "\u0647"], // Heh doachashmee -> Arabic heh
  [/\u06c1/g, "\u0647"], // Heh goal -> Arabic heh
  [/\u06d2/g, "\u064a"], // Yeh barree -> Arabic yeh
  [/\u06d5/g, "\u0647"], // Ae -> Arabic heh
];

const MIRRORED_BRACKETS: Readonly<Record<string, string>> = {
  "(": ")",
  ")": "(",
  "[": "]",
  "]": "[",
  "{": "}",
  "}": "{",
  "<": ">",
  ">": "<",
  "\u00ab": "\u00bb",
  "\u00bb": "\u00ab",
  "\u2039": "\u203a",
  "\u203a": "\u2039",
};

const OPENING_BRACKETS = new Set(["(", "[", "{", "<", "\u00ab", "\u2039"]);
const CLOSING_TO_OPENING: Readonly<Record<string, string>> = {
  ")": "(",
  "]": "[",
  "}": "{",
  ">": "<",
  "\u00bb": "\u00ab",
  "\u203a": "\u2039",
};

function countDirections(text: string): { rtl: number; ltr: number } {
  let rtl = 0;
  let ltr = 0;
  for (const char of text) {
    if (ARABIC_CHAR.test(char)) rtl += 1;
    else if (LATIN_CHAR.test(char)) ltr += 1;
  }
  return { rtl, ltr };
}

/** Converts presentation forms and letter variants to standard Arabic letters. */
function normalizeArabic(text: string): string {
  let output = text.normalize("NFKC");
  for (const [pattern, replacement] of LETTER_VARIANTS) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

/**
 * Detects bracket pairs that were flipped for RTL display. A mirrored line
 * starts with a closing bracket (or nests one inside another), which a
 * correctly ordered line never does.
 */
function bracketsAreMirrored(chars: readonly string[]): boolean {
  const stack: string[] = [];
  for (const char of chars) {
    if (OPENING_BRACKETS.has(char)) {
      stack.push(char);
      continue;
    }
    const expected = CLOSING_TO_OPENING[char];
    if (!expected) continue;
    if (stack.at(-1) === expected) stack.pop();
    else return true;
  }
  return false;
}

/**
 * Swaps brackets that were mirrored for RTL display. Applied only to RTL lines
 * whose bracket order is impossible, and never to brackets inside Latin text
 * (for example a URL).
 */
function unmirrorBrackets(text: string): string {
  const chars = Array.from(text);
  if (!bracketsAreMirrored(chars)) return text;
  return chars
    .map((char, index) => {
      const mirrored = MIRRORED_BRACKETS[char];
      if (!mirrored) return char;
      const before = chars[index - 1] ?? "";
      const after = chars[index + 1] ?? "";
      return ARABIC_CHAR.test(before) || ARABIC_CHAR.test(after) ? mirrored : char;
    })
    .join("");
}

/**
 * Re-inserts detached combining marks next to the letter they decorate. In RTL
 * visual order a mark is drawn at the left edge of its base letter, so it is
 * attached to the nearest run that starts at or just after the mark.
 */
function attachCombiningMarks(
  bases: TextRun[],
  marks: TextRun[],
  rtl: boolean,
  size: number,
): TextRun[] {
  const sequence = [...bases];
  for (const mark of marks) {
    let target: TextRun | undefined;
    if (rtl) {
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const base of bases) {
        const distance = base.x - mark.x;
        if (distance >= -size * 0.15 && distance < bestDistance) {
          bestDistance = distance;
          target = base;
        }
      }
    } else {
      target = bases.find((base) => base.x <= mark.x && mark.x <= base.x + base.width);
    }
    if (!target) continue;
    const position = sequence.indexOf(target);
    if (position >= 0) sequence.splice(position + 1, 0, mark);
  }
  return sequence;
}

function buildLineText(runs: TextRun[], size: number): string {
  const totals = runs.reduce(
    (accumulator, run) => {
      const counts = countDirections(run.str);
      return { rtl: accumulator.rtl + counts.rtl, ltr: accumulator.ltr + counts.ltr };
    },
    { rtl: 0, ltr: 0 },
  );
  const rtlLine = totals.rtl > totals.ltr;

  const ordered = [...runs].sort((a, b) => (rtlLine ? b.x - a.x : a.x - b.x));
  const bases = ordered.filter((run) => !COMBINING_MARKS_ONLY.test(run.str));
  const marks = ordered.filter((run) => COMBINING_MARKS_ONLY.test(run.str));
  const sequence = attachCombiningMarks(bases, marks, rtlLine, size);

  let text = "";
  let previous: TextRun | null = null;
  for (const run of sequence) {
    let piece = run.str;
    if (countDirections(piece).rtl > 0 && PRESENTATION_FORM.test(piece)) {
      // Visual-order shaped glyphs: reverse to logical order, then normalize.
      piece = normalizeArabic(Array.from(piece).reverse().join(""));
    } else {
      piece = normalizeArabic(piece);
    }

    if (previous) {
      const gap = rtlLine
        ? previous.x - (run.x + run.width)
        : run.x - (previous.x + previous.width);
      const tolerance = Math.min(size, run.height || size, previous.height || size) * 0.2;
      const attachedMark = COMBINING_MARKS_ONLY.test(piece);
      if (!attachedMark && gap > tolerance && !/\s$/.test(text) && !/^\s/.test(piece)) {
        text += " ";
      }
    }
    text += piece;
    previous = run;
  }

  const line = text.replace(/[ \t]+/g, " ").trim();
  return rtlLine ? unmirrorBrackets(line) : line;
}

/** Builds the text of one PDF page from its pdf.js text content items. */
export function buildPageText(items: readonly PdfTextItem[]): string {
  const runs: TextRun[] = [];
  for (const item of items) {
    const str = item.str.replace(CONTROL_CHARS, "");
    if (!str.trim()) continue;
    const x = item.transform[4];
    const y = item.transform[5];
    runs.push({
      str,
      x: typeof x === "number" ? x : 0,
      y: typeof y === "number" ? y : 0,
      width: item.width ?? 0,
      height: item.height ?? 0,
    });
  }
  if (runs.length === 0) return "";

  const heights = runs
    .map((run) => run.height)
    .filter((height) => height > 0)
    .sort((a, b) => a - b);
  const size = heights.length > 0 ? (heights[Math.floor(heights.length / 2)] ?? 10) : 10;
  const lineTolerance = Math.max(2, size * 0.5);

  runs.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextRun[][] = [];
  let current: TextRun[] = [];
  let currentY: number | null = null;
  for (const run of runs) {
    if (currentY === null || Math.abs(run.y - currentY) <= lineTolerance) {
      current.push(run);
      if (currentY === null) currentY = run.y;
    } else {
      lines.push(current);
      current = [run];
      currentY = run.y;
    }
  }
  if (current.length > 0) lines.push(current);

  return lines
    .map((line) => buildLineText(line, size))
    .filter(Boolean)
    .join("\n");
}
