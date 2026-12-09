/**
 * Language-aware CV section heading recognition.
 *
 * The importer must map Arabic, English and bilingual headings to canonical
 * profile sections without relying on exact strings. This module normalizes a
 * line for *matching only* (the original text is always preserved for display)
 * and then matches it against a curated set of aliases per section.
 *
 * Two important guarantees:
 *  1. Normalization never mutates user text — it only produces a search key.
 *  2. Headings for non-profile content (missing information, AI instructions,
 *     interests, professional development) are recognized too, so their body
 *     is never silently dumped into the previous section (which is how a
 *     "certifications" section ended up full of prompts in the bug report).
 */

export type SectionKey =
  | "personal"
  | "summary"
  | "experience"
  | "education"
  | "skills"
  | "projects"
  | "certifications"
  | "languages"
  | "interests"
  | "development"
  | "references"
  | "missing"
  | "aiInstructions";

/** Normalize a string into a stable key for heading *matching*. */
export function normalizeForMatch(text: string): string {
  return text
    .replace(/^\uFEFF/, "")
    .trim()
    .replace(/[\u0640]/g, "") // tatweel
    .replace(/[\u064b-\u065f\u0670\u06d6-\u06ed]/g, "") // diacritics/harakat
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ؤ]/g, "و")
    .replace(/[ئ]/g, "ي")
    .replace(/ى/g, "ي")
    .replace(/[\u06a9\u06aa]/g, "ك")
    .replace(/[\u06cc\u0649]/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩۰-۹]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit) >= 0 ? "٠١٢٣٤٥٦٧٨٩".indexOf(digit) : "۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .toLowerCase()
    // Strip leading numbering and bullets.
    .replace(/^[\d٠-٩۰-۹]+\s*[.)、:،\-–—]*\s*/, "")
    .replace(/^[\s•·▪◦●○*\-–—>]+/, "")
    // Strip wrapping brackets/parens.
    .replace(/^[\[({<「『]+/, "")
    .replace(/[\]\)}>」』]+$/, "")
    // Strip trailing punctuation that decorates a heading.
    .replace(/[\s:،,;؛.]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface SectionDefinition {
  key: SectionKey;
  aliases: string[];
}

const DEFINITIONS: SectionDefinition[] = [
  {
    key: "personal",
    aliases: [
      "المعلومات الشخصية",
      "المعلومات الشخصية والتواصل",
      "البيانات الشخصية",
      "بيانات الاتصال",
      "معلومات الاتصال",
      "معلومات التواصل",
      "بيانات شخصية",
      "personal information",
      "contact information",
      "contact details",
      "contact",
      "personal details",
    ],
  },
  {
    key: "summary",
    aliases: [
      "الملخص",
      "الملخص المهني",
      "النبذة",
      "نبذة مهنية",
      "نبذة شخصية",
      "لمحة مهنية",
      "الهدف الوظيفي",
      "professional summary",
      "summary",
      "profile",
      "objective",
      "about me",
      "career objective",
    ],
  },
  {
    key: "experience",
    aliases: [
      "الخبرة",
      "الخبرات",
      "الخبرة المهنية",
      "الخبرة العملية",
      "الخبرات المهنية",
      "الخبرات العملية",
      "السيرة العملية",
      "السجل الوظيفي",
      "التاريخ الوظيفي",
      "العمل والخبرات",
      "work experience",
      "professional experience",
      "employment history",
      "employment",
      "work history",
      "experience",
      "career history",
    ],
  },
  {
    key: "education",
    aliases: [
      "التعليم",
      "التعليم والمؤهلات",
      "المؤهلات التعليمية",
      "المؤهلات الأكاديمية",
      "المؤهلات العلمية",
      "التحصيل العلمي",
      "الشهادات الأكاديمية",
      "الشهادة الجامعية",
      "الدراسة",
      "التعليم والتدريب",
      "education",
      "academic background",
      "academic qualifications",
      "qualifications",
      "education and training",
    ],
  },
  {
    key: "skills",
    aliases: [
      "المهارات",
      "المهارات التقنية",
      "المهارات الشخصية",
      "المهارات البرمجية",
      "المهارات والقدرات",
      "القدرات",
      "الكفاءات",
      "لغات البرمجة",
      "المهارات المهنية",
      "skills",
      "technical skills",
      "soft skills",
      "core skills",
      "core competencies",
      "competencies",
      "expertise",
    ],
  },
  {
    key: "projects",
    aliases: [
      "المشاريع",
      "المشاريع العملية",
      "المشاريع البرمجية",
      "المشاريع الشخصية",
      "المشاريع المنجزة",
      "أعمالي",
      "الأعمال",
      "نماذج العمل",
      "مشاريع",
      "projects",
      "personal projects",
      "selected projects",
      "portfolio",
      "project portfolio",
    ],
  },
  {
    key: "certifications",
    aliases: [
      "الشهادات",
      "الشهادات المهنية",
      "الشهادات والدورات",
      "الدورات",
      "الدورات التدريبية",
      "الدورات والشهادات",
      "الرخص",
      "الرخص المهنية",
      "certifications",
      "certificates",
      "certifications and courses",
      "courses",
      "licenses",
      "licences",
      "training and certifications",
      "professional certifications",
    ],
  },
  {
    key: "languages",
    aliases: ["اللغات", "اللغات المعروفة", "لغات", "languages", "language skills"],
  },
  {
    key: "interests",
    aliases: [
      "الاهتمامات",
      "الاهتمامات المهنية",
      "الاهتمامات الشخصية",
      "الهوايات",
      "interests",
      "professional interests",
      "hobbies",
    ],
  },
  {
    key: "development",
    aliases: [
      "التعلم الذاتي",
      "التطوير المهني",
      "التعلم والتطوير",
      "التدريب الذاتي",
      "التطوير الذاتي",
      "التعليم الذاتي",
      "التدريب",
      "التدريب والتطوير",
      "self-learning",
      "self-learning and development",
      "professional development",
      "self-study",
      "continuous learning",
      "personal development",
    ],
  },
  {
    key: "references",
    aliases: ["المراجع", "التوصيات", "أشخاص يمكن الرجوع إليهم", "references", "referees"],
  },
  {
    key: "missing",
    aliases: [
      "معلومات ناقصة",
      "معلومات يجب إكمالها",
      "معلومات يجب اكمالها",
      "معلومات يجب تعبئتها",
      "بيانات يجب إكمالها",
      "معلومات غير مكتملة",
      "معلومات مطلوب إكمالها",
      "أكمل لاحقاً",
      "أكمل لاحقا",
      "ليتم إكمالها لاحقاً",
      "ليتم اكمالها لاحقا",
      "بيانات ناقصة",
      "عناصر يجب إكمالها",
      "to be completed",
      "to complete later",
      "missing information",
      "information to complete",
      "complete later",
      "pending",
      "to fill",
      "to be added",
    ],
  },
  {
    key: "aiInstructions",
    aliases: [
      "تعليمات",
      "تعليمات للسيرة الذاتية",
      "تعليمات التوليد",
      "تعليمات للذكاء الاصطناعي",
      "ملاحظات للذكاء الاصطناعي",
      "إرشادات",
      "إرشادات للسيرة الذاتية",
      "تعليمات الاستخدام",
      "instructions",
      "ai instructions",
      "instructions for ai",
      "generation instructions",
      "notes for ai",
      "guidelines",
    ],
  },
];

const NORMALIZED_DEFINITIONS = DEFINITIONS.map((definition) => ({
  key: definition.key,
  aliases: definition.aliases.map(normalizeForMatch),
}));

interface HeadingMatch {
  key: SectionKey;
  matched: string;
}

/**
 * Whether a line looks like a heading rather than a body sentence. A heading
 * is short, has no sentence terminator, no URL and no year.
 */
function isHeadingShape(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 80) return false;
  if (/\s/.test(trimmed) && trimmed.split(/\s+/).length > 9) return false;
  if (/[؟?]/.test(trimmed)) return false;
  if (/https?:\/\//i.test(trimmed)) return false;
  if (/\b(19|20)\d{2}\b/.test(trimmed)) return false;
  return true;
}

/**
 * Detect a section heading in a line. Returns the canonical key and the raw
 * matched alias text, or null when the line is not a recognized heading.
 */
export function detectSectionHeading(line: string): HeadingMatch | null {
  if (!isHeadingShape(line)) return null;
  const normalized = normalizeForMatch(line);
  if (!normalized) return null;

  let best: HeadingMatch | null = null;
  for (const definition of NORMALIZED_DEFINITIONS) {
    for (const alias of definition.aliases) {
      if (alias.length < 2) continue;
      // The alias must sit at a word boundary at the start of the heading.
      if (!normalized.startsWith(alias)) continue;
      const following = normalized[alias.length];
      if (following && !/[\s-]/.test(following ?? "")) continue;
      if (!best || alias.length > best.matched.length) {
        best = { key: definition.key, matched: alias };
      }
    }
  }
  return best;
}

/** All canonical section keys that map to a profile proposal field. */
export const PROFILE_SECTION_KEYS: ReadonlySet<string> = new Set<string>([
  "personal",
  "summary",
  "experience",
  "education",
  "skills",
  "projects",
  "certifications",
  "languages",
]);

/**
 * Sections whose body is preserved for review but never mapped into a profile
 * field automatically (interests, professional development, missing-info
 * reminders, AI instructions, references).
 */
export const UNCLASSIFIED_SECTION_KEYS: ReadonlySet<SectionKey> = new Set<SectionKey>([
  "interests",
  "development",
  "references",
  "missing",
  "aiInstructions",
]);

const INSTRUCTION_AR_CUES =
  /(أضف|أضيف|اذكر|حدد|أكمل|املأ|أجب|أدخل|ضع|وضح|اكتب|أدرج|قم بإضافة|قم بكتابة|يرجى|مطلوب|يجب إكمال|يجب اكمال|اتركه|سؤال|إجابة|كم سنة|متى|ما هي|غير مكتمل|ناقص|لاحقاً|لاحقا|قريباً|قريبا|ليتم|مفقود|أخرى|إضافي|أسماء|تواريخ|تفاصيل|تاريخ بدء|بيانات|معلومات ناقصة)/;

const INSTRUCTION_EN_CUES =
  /\b(add|list|specify|enter|complete|fill|mention|write|provide|insert|leave|to be completed|to be added|tbd|todo|pending|later|missing|n\/a|not specified)\b/i;

/** True when a line is a prompt, instruction or missing-info reminder. */
export function isInstructionOrPrompt(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/[؟?]\s*$/.test(trimmed)) return true;
  if (/[:：]\s*$/.test(trimmed) && trimmed.split(/\s+/).length <= 6) return true;
  if (INSTRUCTION_AR_CUES.test(trimmed)) return true;
  if (INSTRUCTION_EN_CUES.test(trimmed)) return true;
  return false;
}

const CERT_CUE_AR =
  /(شهادة|دورة|دورات|تدريب|معتمد|معتمدة|اعتماد|رخصة|مرخص|متخصص معتمد|certificate|certification|certified|course|training|license|licence|accredited|credential|badge)/i;

/**
 * Whether a line plausibly describes a real certification/course. A stray
 * prompt, date note or client name will not match.
 */
export function looksLikeCertification(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 140) return false;
  if (isInstructionOrPrompt(trimmed)) return false;
  if (CERT_CUE_AR.test(trimmed)) return true;
  // A named credential usually carries a year, a URL, or an "issuer — name"
  // separator.
  if (/\b(19|20)\d{2}\b/.test(trimmed)) return true;
  if (/https?:\/\//i.test(trimmed)) return true;
  if (/[|–—,:]\s*/.test(trimmed) && /(أكاديمية|جامعة|معهد|منصة|مركز|أكاديمية|linkedin|coursera|udemy|udacity|google|microsoft|aws|cisco|oracle|academy|university|institute)/i.test(trimmed)) {
    return true;
  }
  return false;
}
