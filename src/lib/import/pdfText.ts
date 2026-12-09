/**
 * Rebuilds readable text from a pdf.js page.
 *
 * `getTextContent()` cannot be used for Arabic: pdf.js runs a bidi transform
 * over every text chunk, normalizes ligatures, and returns chunks in an order
 * that mixes visual and logical sequences. The result is text where words are
 * reversed, split, or reordered, which no post-processing can reliably undo.
 *
 * The page operator list is a better source. It exposes the glyphs exactly as
 * the PDF content stream lays them out, in left-to-right visual order, with
 * positions and advances that are independent of pdf.js's bidi transform.
 * This module therefore turns operator lists into positioned text runs and
 * rebuilds lines from their geometry:
 *
 * 1. Runs are grouped into visual lines by baseline.
 * 2. The page direction is decided from the script of the whole document.
 * 3. A line containing Arabic in an RTL page is rebuilt from right to left;
 *    Latin islands (URLs, e-mail addresses, Latin phrases) stay in their own
 *    direction so their characters are never reversed.
 * 4. Presentation forms (U+FB50–U+FEFC) and letter variants are normalized
 *    after the visual-order text has been turned back into logical order.
 * 5. Mirrored brackets and detached combining marks are repaired.
 */

/** The subset of a pdf.js text item that this module needs. */
export interface PdfTextItem {
  str: string;
  width?: number;
  height?: number;
  /**
   * Glyph-sized pieces of `str`, in content-stream order. A ligature glyph can
   * map to several code points (for example `شر`); reversing its characters
   * would corrupt it, so reconstruction reverses these atoms instead.
   */
  atoms?: string[];
  /** Six-number text matrix; indexes 4 and 5 hold the device x/y position. */
  transform: number[];
}

/** The structural part of a pdf.js operator list that this module reads. */
export interface PdfOperatorList {
  fnArray: readonly number[];
  argsArray: readonly (readonly unknown[])[];
}

/** The pdf.js operator codes used while walking an operator list. */
export interface PdfOperatorCodes {
  save?: number;
  restore?: number;
  transform?: number;
  paintFormXObjectBegin?: number;
  paintFormXObjectEnd?: number;
  paintImageXObject?: number;
  paintInlineImageXObject?: number;
  paintImageMaskXObject?: number;
  paintImageXObjectRepeat?: number;
  beginText?: number;
  setFont?: number;
  setTextMatrix?: number;
  moveText?: number;
  setLeadingMoveText?: number;
  setLeading?: number;
  nextLine?: number;
  setHScale?: number;
  setTextRise?: number;
  setCharSpacing?: number;
  setWordSpacing?: number;
  showText?: number;
  showSpacedText?: number;
  nextLineShowText?: number;
  nextLineSetSpacingShowText?: number;
}

export interface ExtractedPageItems {
  items: PdfTextItem[];
  /** True when the page paints a raster image, used to detect scans. */
  hasImages: boolean;
}

export interface BuildPageTextOptions {
  /**
   * Direction of the whole document. When supplied it overrides the per-page
   * script count, which keeps Arabic pages readable even when they contain
   * many Latin skill keywords.
   */
  documentRtl?: boolean;
}

interface TextRun {
  text: string;
  /** Glyph-sized atoms, in visual order; `text === atoms.join("")`. */
  atoms: string[];
  x: number;
  y: number;
  width: number;
  height: number;
}

type DirectionKind = "R" | "L" | "N";

type Matrix = readonly [number, number, number, number, number, number];

const IDENTITY_MATRIX: Matrix = [1, 0, 0, 1, 0, 0];

const ARABIC_LETTER =
  /[\u0610-\u061a\u0621-\u064a\u064b-\u065f\u066e-\u06d3\u06d5\u06d6-\u06ed\u06e5\u06e6\u06ee\u06ef\u06fa-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufefc]/g;
const LATIN_LETTER = /[A-Za-z\u00c0-\u024f]/g;
const LATIN_OR_DIGIT = /[A-Za-z0-9\u00c0-\u024f\u0660-\u0669\u06f0-\u06f9]/;
const BRACKET_TOKEN = /^[()[\]{}<>\u00ab\u00bb\u2039\u203a]+$/;
const NUMERIC_PUNCTUATION = /^[+\-.,/%$#]+$/;
const ARABIC_PUNCTUATION = /[\u060c\u061b\u061f]/;
const ARABIC_LETTER_TEST = /[\u0621-\u064a\ufb50-\ufdff\ufe70-\ufefc]/;

/** Formatting controls and unmapped-glyph placeholders that carry no text. */
const CONTROL_CHARS =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** Persian/Urdu letter variants that fonts use for the same Arabic letters. */
const LETTER_VARIANTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\u06cc/g, "\u064a"], // Farsi yeh -> Arabic yeh
  [/\u06a9/g, "\u0643"], // Keheh -> Arabic kaf
  [/\u06be/g, "\u0647"], // Heh doachashmee -> Arabic heh
  [/\u06c1/g, "\u0647"], // Heh goal -> Arabic heh
  [/\u06d2/g, "\u064a"], // Yeh barree -> Arabic yeh
  [/\u06d5/g, "\u0647"], // Ae -> Arabic heh
];

const COMBINING_MARK = /[\u064b-\u065f\u0670\u06d6-\u06ed]/;
const BASE_OR_MARK = /[\u0621-\u064a\u064b-\u065f\u0670\u06d6-\u06ed]/;
/** Runs that only carry combining marks (and spaces) belong to another run. */
const COMBINING_MARKS_ONLY =
  /^[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed ]+$/;

/** A mark run must contain at least one combining mark, not just spaces. */
function isMarkRun(text: string): boolean {
  return COMBINING_MARKS_ONLY.test(text) && COMBINING_MARK.test(text);
}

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

/* ------------------------- matrix helpers ------------------------- */

function toMatrix(value: unknown): Matrix | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as ArrayLike<unknown>;
  if (typeof candidate.length !== "number" || candidate.length < 6) return null;
  const entries = [
    candidate[0],
    candidate[1],
    candidate[2],
    candidate[3],
    candidate[4],
    candidate[5],
  ];
  if (!entries.every((entry) => typeof entry === "number")) return null;
  return [
    entries[0] as number,
    entries[1] as number,
    entries[2] as number,
    entries[3] as number,
    entries[4] as number,
    entries[5] as number,
  ];
}

function multiplyMatrices(m1: Matrix, m2: Matrix): Matrix {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function translateMatrix(matrix: Matrix, x: number, y: number): Matrix {
  return [
    matrix[0],
    matrix[1],
    matrix[2],
    matrix[3],
    matrix[0] * x + matrix[2] * y + matrix[4],
    matrix[1] * x + matrix[3] * y + matrix[5],
  ];
}

function numberArgument(args: readonly unknown[], index: number): number | null {
  const value = args[index];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/* ---------------------- operator-list walker ---------------------- */

interface TextState {
  textMatrix: Matrix;
  textLineMatrix: Matrix;
  fontSize: number;
  leading: number;
  textRise: number;
  horizontalScale: number;
  charSpacing: number;
  wordSpacing: number;
}

interface PdfGlyph {
  unicode?: string | null;
  width?: number;
  originalCharCode?: number;
}

function isGlyph(value: unknown): value is PdfGlyph {
  return typeof value === "object" && value !== null;
}

function showTextRun(
  elements: readonly unknown[],
  state: TextState,
  ctm: Matrix,
  items: PdfTextItem[],
): void {
  const fontMatrix = multiplyMatrices(state.textMatrix, [
    state.fontSize * state.horizontalScale,
    0,
    0,
    state.fontSize,
    0,
    state.textRise,
  ]);
  const start = multiplyMatrices(ctm, fontMatrix);

  let text = "";
  const atoms: string[] = [];
  for (const element of elements) {
    if (typeof element === "string") {
      text += element;
      for (const char of Array.from(element)) atoms.push(char);
      continue;
    }
    if (typeof element === "number") {
      // A TJ displacement is expressed in thousandths of text space.
      const delta = element * (-state.fontSize / 1000) * state.horizontalScale;
      state.textMatrix = translateMatrix(state.textMatrix, delta, 0);
      continue;
    }
    if (!isGlyph(element)) continue;

    const value = typeof element.unicode === "string" ? element.unicode : "";
    text += value;
    if (value) atoms.push(value);
    const isSpace = element.originalCharCode === 0x20 || value === " ";
    const advance =
      (element.width ?? 0) * 0.001 * state.fontSize * state.horizontalScale +
      state.charSpacing +
      (isSpace ? state.wordSpacing * state.horizontalScale : 0);
    state.textMatrix = translateMatrix(state.textMatrix, advance, 0);
  }

  if (!text) return;

  const end = multiplyMatrices(
    ctm,
    multiplyMatrices(state.textMatrix, [
      state.fontSize * state.horizontalScale,
      0,
      0,
      state.fontSize,
      0,
      state.textRise,
    ]),
  );

  items.push({
    str: text,
    atoms,
    transform: [1, 0, 0, 1, start[4], start[5]],
    // The CTM often contains a scale (Chrome embeds a 0.75 CSS-to-point
    // scale), so a text-space advance must be converted to device space.
    width: end[4] - start[4],
    height: Math.abs(state.fontSize * Math.hypot(ctm[2], ctm[3])),
  });
}

/**
 * Converts a pdf.js operator list into positioned text runs in visual order.
 * Also reports whether the page paints a raster image so callers can tell an
 * image-only scan apart from a genuinely empty document.
 */
export function extractItemsFromOperatorList(
  operators: PdfOperatorList,
  codes: PdfOperatorCodes,
): ExtractedPageItems {
  const items: PdfTextItem[] = [];
  let hasImages = false;
  let ctm: Matrix = IDENTITY_MATRIX;
  const stateStack: Matrix[] = [];
  const state: TextState = {
    textMatrix: IDENTITY_MATRIX,
    textLineMatrix: IDENTITY_MATRIX,
    fontSize: 10,
    leading: 0,
    textRise: 0,
    horizontalScale: 1,
    charSpacing: 0,
    wordSpacing: 0,
  };

  for (let index = 0; index < operators.fnArray.length; index += 1) {
    const operator = operators.fnArray[index];
    const args = operators.argsArray[index] ?? [];

    if (
      operator === codes.save ||
      operator === codes.paintFormXObjectBegin
    ) {
      stateStack.push(ctm);
      if (operator === codes.paintFormXObjectBegin) {
        const formMatrix = toMatrix(args[0]);
        if (formMatrix) ctm = multiplyMatrices(ctm, formMatrix);
      }
      continue;
    }

    if (operator === codes.restore || operator === codes.paintFormXObjectEnd) {
      ctm = stateStack.pop() ?? ctm;
      continue;
    }

    if (operator === codes.transform) {
      const transform = toMatrix(args);
      if (transform) ctm = multiplyMatrices(ctm, transform);
      continue;
    }

    if (
      operator === codes.paintImageXObject ||
      operator === codes.paintInlineImageXObject ||
      operator === codes.paintImageMaskXObject ||
      operator === codes.paintImageXObjectRepeat
    ) {
      hasImages = true;
      continue;
    }

    if (operator === codes.beginText) {
      state.textMatrix = IDENTITY_MATRIX;
      state.textLineMatrix = IDENTITY_MATRIX;
      continue;
    }

    if (operator === codes.setFont) {
      const size = numberArgument(args, 1);
      if (size !== null && size > 0) state.fontSize = size;
      continue;
    }

    if (operator === codes.setTextMatrix) {
      // pdf.js wraps this operator's six numbers in a Float32Array.
      const matrix = toMatrix(args[0]);
      if (matrix) {
        state.textMatrix = matrix;
        state.textLineMatrix = matrix;
      }
      continue;
    }

    if (operator === codes.moveText || operator === codes.setLeadingMoveText) {
      const tx = numberArgument(args, 0) ?? 0;
      const ty = numberArgument(args, 1) ?? 0;
      if (operator === codes.setLeadingMoveText) state.leading = -ty;
      state.textLineMatrix = translateMatrix(state.textLineMatrix, tx, ty);
      state.textMatrix = state.textLineMatrix;
      continue;
    }

    if (operator === codes.nextLine) {
      state.textLineMatrix = translateMatrix(state.textLineMatrix, 0, -state.leading);
      state.textMatrix = state.textLineMatrix;
      continue;
    }

    if (operator === codes.setLeading) {
      state.leading = numberArgument(args, 0) ?? state.leading;
      continue;
    }

    if (operator === codes.setHScale) {
      const scale = numberArgument(args, 0);
      if (scale !== null) state.horizontalScale = scale / 100;
      continue;
    }

    if (operator === codes.setTextRise) {
      state.textRise = numberArgument(args, 0) ?? state.textRise;
      continue;
    }

    if (operator === codes.setCharSpacing) {
      state.charSpacing = numberArgument(args, 0) ?? state.charSpacing;
      continue;
    }

    if (operator === codes.setWordSpacing) {
      state.wordSpacing = numberArgument(args, 0) ?? state.wordSpacing;
      continue;
    }

    if (
      operator !== codes.showText &&
      operator !== codes.showSpacedText &&
      operator !== codes.nextLineShowText &&
      operator !== codes.nextLineSetSpacingShowText
    ) {
      continue;
    }

    if (
      operator === codes.nextLineShowText ||
      operator === codes.nextLineSetSpacingShowText
    ) {
      state.textLineMatrix = translateMatrix(state.textLineMatrix, 0, -state.leading);
      state.textMatrix = state.textLineMatrix;
    }

    if (operator === codes.nextLineSetSpacingShowText) {
      state.wordSpacing = numberArgument(args, 1) ?? state.wordSpacing;
      state.charSpacing = numberArgument(args, 2) ?? state.charSpacing;
    }

    const elements = args[0];
    if (Array.isArray(elements)) {
      showTextRun(elements, state, ctm, items);
    }
  }

  return { items, hasImages };
}

/* ------------------------ text reconstruction ------------------------ */

function countArabic(text: string): number {
  return (text.match(ARABIC_LETTER) ?? []).length;
}

function countLatin(text: string): number {
  return (text.match(LATIN_LETTER) ?? []).length;
}

function directionKind(text: string): DirectionKind {
  if (countArabic(text) > 0) return "R";
  if (LATIN_OR_DIGIT.test(text)) return "L";
  return "N";
}

/** Decides a document's direction, which is more stable than per-line counts. */
export function detectDocumentRtl(items: readonly PdfTextItem[]): boolean {
  let arabic = 0;
  let latin = 0;
  for (const item of items) {
    arabic += countArabic(item.str);
    latin += countLatin(item.str);
  }
  return arabic > 0 && arabic > latin;
}

function toRuns(items: readonly PdfTextItem[]): TextRun[] {
  const runs: TextRun[] = [];
  for (const item of items) {
    const atoms = (item.atoms ?? Array.from(item.str))
      .map((atom) => atom.replace(CONTROL_CHARS, ""))
      .filter((atom) => atom.length > 0);
    const text = atoms.join("");
    if (!text.trim()) continue;
    const x = item.transform[4];
    const y = item.transform[5];
    runs.push({
      text,
      atoms,
      x: typeof x === "number" ? x : 0,
      y: typeof y === "number" ? y : 0,
      width: item.width ?? 0,
      height: item.height ?? 0,
    });
  }
  return runs;
}

/** Removes spaces inserted between an Arabic letter and its combining marks. */
function attachCombiningMarks(text: string): string {
  let output = text;
  let previous = "";
  while (output !== previous) {
    previous = output;
    output = output.replace(
      new RegExp(`(${BASE_OR_MARK.source})[ \\t]+(?=${COMBINING_MARK.source})`, "g"),
      "$1",
    );
  }
  return output;
}

/** Converts presentation forms and letter variants to standard Arabic letters. */
function normalizeLine(line: string): string {
  let output = line.normalize("NFKC");
  for (const [pattern, replacement] of LETTER_VARIANTS) {
    output = output.replace(pattern, replacement);
  }
  return attachCombiningMarks(output)
    .replace(CONTROL_CHARS, "")
    .replace(/[\u00a0\u2009\u202f]/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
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
 * (for example a URL or `(SEO)`).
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
      return ARABIC_LETTER_TEST.test(before) || ARABIC_LETTER_TEST.test(after)
        ? mirrored
        : char;
    })
    .join("");
}

/** Inserts a synthetic space run wherever adjacent glyphs have a real gap. */
function insertGapSpaces(runs: readonly TextRun[], size: number): TextRun[] {
  const output: TextRun[] = [];
  let previous: TextRun | null = null;

  for (const run of runs) {
    if (isMarkRun(run.text)) {
      output.push(run);
      continue;
    }

    if (previous) {
      const gap = run.x - (previous.x + previous.width);
      const tolerance =
        Math.min(size, run.height || size, previous.height || size) * 0.18;
      const boundariesHaveSpace =
        /\s$/.test(previous.text) || /^\s/.test(run.text);
      if (gap > tolerance && !boundariesHaveSpace) {
        // A mark that was emitted after its base may already sit in `output`;
        // insert the space before it so it stays between the two words.
        let insertAt = output.length;
        while (insertAt > 0 && isMarkRun(output[insertAt - 1]!.text)) insertAt -= 1;
        output.splice(insertAt, 0, {
          text: " ",
          atoms: [" "],
          x: previous.x + previous.width,
          y: run.y,
          width: gap,
          height: run.height,
        });
      }
    }
    output.push(run);
    previous = run;
  }
  return output;
}

/**
 * Attaches detached combining-mark runs to the base letter they decorate. In
 * RTL text a mark is drawn above (or below) its base, so its x position can sit
 * just to the right of the base glyph's start. Sorting by x would then move the
 * mark past the letter; instead the mark is moved immediately before the base
 * in visual order, which puts it after the base once the line is reversed.
 */
function attachMarkRuns(runs: readonly TextRun[], rtl: boolean, size: number): TextRun[] {
  const sequence = runs.filter((run) => !isMarkRun(run.text));
  const marks = runs.filter((run) => isMarkRun(run.text));
  const bases = sequence.filter((run) => countArabic(run.text) > 0);
  if (bases.length === 0 || marks.length === 0) return [...runs];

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
    if (position < 0) continue;
    const text = mark.text.replace(/\s+/g, "");
    if (!text) continue;
    sequence.splice(rtl ? position : position + 1, 0, {
      ...mark,
      text,
      atoms: [text],
    });
  }
  return sequence;
}

/**
 * Resolves neutral runs (spaces, punctuation) to RTL or LTR. Punctuation that
 * belongs to a Latin token, including the brackets around `(SEO)` and numeric
 * signs in phone numbers, is attached to that token so it is never reversed.
 */
function resolveDirections(
  runs: readonly TextRun[],
  rtl: boolean,
  size: number,
): DirectionKind[] {
  const kinds = runs.map((run) => directionKind(run.text));
  const resolved = [...kinds];
  const gapTolerance = Math.max(1, size * 0.25);

  for (let index = 0; index < kinds.length; index += 1) {
    if (kinds[index] !== "N") continue;

    const run = runs[index];
    const previous = runs[index - 1];
    const next = runs[index + 1];
    if (!run) continue;

    const attachedLeft =
      previous !== undefined &&
      kinds[index - 1] === "L" &&
      run.x - (previous.x + previous.width) <= gapTolerance;
    const attachedRight =
      next !== undefined &&
      kinds[index + 1] === "L" &&
      next.x - (run.x + run.width) <= gapTolerance;
    const onlyWhitespace = /^\s*$/.test(run.text);
    const isBracket = BRACKET_TOKEN.test(run.text);
    const isNumericPunctuation = NUMERIC_PUNCTUATION.test(run.text);
    const neighbourIsNumeric = (neighbour: TextRun | undefined) =>
      neighbour !== undefined && /[0-9\u0660-\u0669\u06f0-\u06f9]/.test(neighbour.text);
    const attachable =
      !onlyWhitespace &&
      !/\s/.test(run.text) &&
      (isBracket ||
        (isNumericPunctuation &&
          (neighbourIsNumeric(previous) || neighbourIsNumeric(next))));

    if (
      attachable &&
      (attachedLeft || attachedRight) &&
      !ARABIC_PUNCTUATION.test(run.text)
    ) {
      resolved[index] = "L";
      continue;
    }

    let left: DirectionKind | null = null;
    let right: DirectionKind | null = null;
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      if (kinds[cursor] !== "N") {
        left = kinds[cursor] ?? null;
        break;
      }
    }
    for (let cursor = index + 1; cursor < kinds.length; cursor += 1) {
      if (kinds[cursor] !== "N") {
        right = kinds[cursor] ?? null;
        break;
      }
    }

    if (left !== null && left === right) resolved[index] = left;
    else resolved[index] = rtl ? "R" : "L";
  }

  return resolved;
}

function buildLineText(runs: readonly TextRun[], pageRtl: boolean, size: number): string {
  const ordered = [...runs].sort((a, b) => a.x - b.x);
  // Marks have no horizontal advance and are skipped by gap detection.
  const withGaps = insertGapSpaces(ordered, size);
  const arabicCount = runs.reduce((total, run) => total + countArabic(run.text), 0);
  const latinCount = runs.reduce((total, run) => total + countLatin(run.text), 0);
  const hasArabic = arabicCount > 0;
  const rtl = hasArabic && (pageRtl || arabicCount >= latinCount);
  const sequenceRuns = attachMarkRuns(withGaps, rtl, size);

  const directions = resolveDirections(sequenceRuns, rtl, size);
  const units: Array<{ kind: DirectionKind; atoms: string[] }> = [];
  for (let index = 0; index < sequenceRuns.length; index += 1) {
    const run = sequenceRuns[index];
    const kind = directions[index];
    if (!run || !kind) continue;
    const last = units.at(-1);
    if (last && last.kind === kind) last.atoms.push(...run.atoms);
    else units.push({ kind, atoms: [...run.atoms] });
  }

  const sequence = rtl ? [...units].reverse() : units;
  let text = "";
  for (const unit of sequence) {
    // Every Arabic run comes from the content stream in visual order, so its
    // atoms are reversed as part of turning the line back into logical order.
    // Reversing atoms (one per glyph) rather than characters keeps ligature
    // glyphs such as `شر` intact. Latin islands keep their own internal order.
    const atoms = unit.kind === "R" ? [...unit.atoms].reverse() : unit.atoms;
    text += atoms.join("");
  }

  const line = normalizeLine(text);
  return rtl ? unmirrorBrackets(line) : line;
}

/** Splits runs into visual lines by baseline, top to bottom. */
function groupLines(runs: readonly TextRun[]): TextRun[][] {
  const heights = runs
    .map((run) => run.height)
    .filter((height) => height > 0)
    .sort((a, b) => a - b);
  const size = heights[Math.floor(heights.length / 2)] ?? 10;
  const tolerance = Math.max(2, size * 0.55);

  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextRun[][] = [];
  let current: TextRun[] = [];
  let currentY: number | null = null;
  for (const run of sorted) {
    if (currentY === null || Math.abs(run.y - currentY) <= tolerance) {
      current.push(run);
      if (currentY === null) currentY = run.y;
    } else {
      lines.push(current);
      current = [run];
      currentY = run.y;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

/** Builds the text of one PDF page from positioned text runs. */
export function buildPageText(
  items: readonly PdfTextItem[],
  options: BuildPageTextOptions = {},
): string {
  const runs = toRuns(items);
  if (runs.length === 0) return "";

  const heights = runs
    .map((run) => run.height)
    .filter((height) => height > 0)
    .sort((a, b) => a - b);
  const size = heights[Math.floor(heights.length / 2)] ?? 10;
  const pageRtl =
    options.documentRtl ??
    (runs.some((run) => countArabic(run.text) > 0) &&
      runs.reduce((total, run) => total + countArabic(run.text), 0) >
        runs.reduce((total, run) => total + countLatin(run.text), 0));

  return groupLines(runs)
    .map((line) => buildLineText(line, pageRtl, size))
    .filter(Boolean)
    .join("\n");
}
