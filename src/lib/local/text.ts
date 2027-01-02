/**
 * Language-agnostic text utilities for the offline engine. They are deliberately
 * simple and deterministic: the local engine never rewrites facts, it only
 * selects, ranks and omits.
 */

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u064b-\u065f\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}+#./\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOPWORDS = new Set(
  `a an the and or but if then than that this these those for with without within from into to of in on at by as is are was were be been being will would can could should may might must have has had do does did not no nor so very more most other such own same too also just about above after again against all am any because before below between both during each few further here how i it its itself me my myself once only out over s t under until up what when where which while who whom why you your yours yourself we our us their they them he she his her their there here
  على في من إلى عن مع بدون داخل بين حول عند لدى قد كان كانت يكون تكون هذا هذه ذلك تلك أو و ثم لكن إذا إن أن لا ما هل كل بعض غير حتى بعد قبل خلال ضد نحو منذ دون سوف يمكن قد يجب ينبغي له لها لهم هو هي هم نحن أنا أنت كما أي حيث لأن كي بينما أيضا جدا جدا
  job role position company team work working experience years year ability skills skill knowledge strong excellent good great required requirements preferred plus nice must have has using use used new
  وظيفة دور شركة فريق عمل خبرة سنوات سنة مهارات مهارة معرفة قدرة قوي ممتاز جيد مطلوب متطلبات مفضل خبره`
    .split(/\s+/)
    .filter(Boolean),
);

export function tokenize(text: string): string[] {
  return normalize(text)
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOPWORDS.has(token) && !/^\d+$/.test(token));
}

export function keywordSet(text: string): Set<string> {
  return new Set(tokenize(text));
}

/** Frequency-ranked unigrams and bigrams; used only for the offline fallback. */
export function extractKeywordPhrases(text: string, limit = 20): string[] {
  const words = normalize(text).split(/\s+/).filter(Boolean);
  const counts = new Map<string, number>();
  words.forEach((word, index) => {
    if (word.length > 3 && !STOPWORDS.has(word) && !/^\d+$/.test(word)) {
      counts.set(word, (counts.get(word) ?? 0) + 1);
      const next = words[index + 1];
      if (next && next.length > 3 && !STOPWORDS.has(next) && !/^\d+$/.test(next)) {
        const phrase = `${word} ${next}`;
        counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
      }
    }
  });
  return [...counts.entries()]
    .filter(([phrase, count]) => count > 1 || phrase.includes(" "))
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([phrase]) => phrase);
}

const CUE_REQUIRED = /(require|required|must|mandatory|essential|proficien|experience (in|with)|knowledge of|familiar|ability to|qualification|مطلوب|يجب|خبرة في|إجادة|معرفة ب|القدرة على|مؤهل)/i;
const CUE_PREFERRED = /(preferred|nice to have|plus|advantage|desirable|bonus|مفضل|ميزة|يفضل|حسنًا|اضافي)/i;
const CUE_RESPONSIBILITY = /(responsib|duties|you will|accountab|day to day|المسؤوليات|ستقوم|مهام)/i;

export function splitCueLines(text: string): Array<{ line: string; required: boolean; preferred: boolean; responsibility: boolean }> {
  return text
    .split(/\r?\n/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-Z\u0600-\u06FF])/))
    .map((line) => line.replace(/^[\s•·*\-–—\d.)]+/, "").trim())
    .filter((line) => line.length > 2)
    .map((line) => ({
      line,
      required: CUE_REQUIRED.test(line),
      preferred: CUE_PREFERRED.test(line),
      responsibility: CUE_RESPONSIBILITY.test(line),
    }));
}

const GENERIC_SKILL_HINTS = [
  "communication",
  "leadership",
  "management",
  "customer service",
  "problem solving",
  "teamwork",
  "negotiation",
  "analysis",
  "planning",
  "budget",
  "sales",
  "marketing",
  "accounting",
  "recruiting",
  "training",
  "excel",
  "word",
  "powerpoint",
  "sql",
  "python",
  "javascript",
  "typescript",
  "react",
  "node",
  "java",
  "c#",
  "c++",
  "figma",
  "photoshop",
  "illustrator",
  "autocad",
  "revit",
  "sap",
  "salesforce",
  "quickbooks",
  "tableau",
  "power bi",
  "project management",
  "agile",
  "scrum",
  "kanban",
  "git",
  "docker",
  "kubernetes",
  "aws",
  "azure",
  "gcp",
  "linux",
  "windows",
  "troubleshooting",
  "quality assurance",
  "data analysis",
  "machine learning",
  "seo",
  "content writing",
  "copywriting",
  "social media",
  "crm",
  "erp",
  "patient care",
  "nursing",
  "teaching",
  "curriculum",
  "logistics",
  "supply chain",
  "procurement",
  "auditing",
  "compliance",
  "risk management",
  "التواصل",
  "القيادة",
  "الإدارة",
  "خدمة العملاء",
  "تحليل البيانات",
  "المحاسبة",
  "المبيعات",
  "التسويق",
];

/** Split a requirement line into candidate skill phrases. */
export function phrasesFromLine(line: string): string[] {
  const cleaned = line
    .replace(
      /^(requires?|required|must have|must|proficien\w* (in|with)|experience (in|with)|knowledge of|familiarity with|ability to|strong|excellent|good|solid)\s+/i,
      "",
    )
    .replace(/[.:;]$/, "")
    .trim();
  return cleaned
    // \b is ASCII-only in JS, so \bو\b / \bأو\b could never match and Arabic
    // requirement lines were never split on their conjunctions. Use Unicode
    // letter/number lookarounds instead, and accept the Arabic comma and
    // semicolon as separators alongside their ASCII counterparts.
    .split(/\s*(?:,|;|،|؛|\/|·|•|\band\b|\bor\b|(?<![\p{L}\p{N}])(?:أو|و)(?![\p{L}\p{N}]))\s*/u)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2 && part.length <= 55)
    .slice(0, 12);
}

export function detectSkillHints(text: string): string[] {
  const normalized = normalize(text);
  return GENERIC_SKILL_HINTS.filter((hint) => normalized.includes(normalize(hint)));
}

export function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  const normalizedHaystack = normalize(haystack);
  const normalizedNeedle = normalize(needle);
  if (!normalizedNeedle) return 0;
  let count = 0;
  let index = normalizedHaystack.indexOf(normalizedNeedle);
  while (index !== -1) {
    count += 1;
    index = normalizedHaystack.indexOf(normalizedNeedle, index + normalizedNeedle.length);
  }
  return count;
}

export function containsPhrase(haystack: string, needle: string): boolean {
  const normalizedHaystack = ` ${normalize(haystack)} `;
  const normalizedNeedle = normalize(needle);
  if (!normalizedNeedle) return false;
  if (normalizedHaystack.includes(` ${normalizedNeedle} `)) return true;
  // Multi-word skill: require most tokens to appear.
  const tokens = normalizedNeedle.split(" ").filter((token) => token.length > 2);
  if (tokens.length < 2) return normalizedHaystack.includes(normalizedNeedle);
  return tokens.every((token) => normalizedHaystack.includes(token));
}

export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export const knownSkillPhrases = GENERIC_SKILL_HINTS;
