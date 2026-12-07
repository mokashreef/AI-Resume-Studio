import type {
  JobAnalysis,
  MatchAnalysis,
  MatchItem,
  MatchStrength,
} from "@/types/analysis";
import type { Profile } from "@/types/profile";
import type { ResumeLanguage } from "@/types/resume";
import type { MatchRequirement } from "@/lib/ai/prompts";
import { buildMatchRequirements } from "./merge";
import { containsPhrase, normalize, tokenize } from "@/lib/local/text";

export type AIGrade = "confirmed" | "partial" | "missing" | "unverified";

export interface AIMatchEvidence {
  id: string;
  quote: string;
}

export interface AIMatch {
  index: number;
  strength: AIGrade;
  evidence: AIMatchEvidence[];
  reason?: string;
}

interface ProfileEvidence {
  id: string;
  kind: "skill" | "language" | "experience" | "education" | "certification" | "project";
  text: string;
  label: string;
  /** Explicitly listed skills/languages are stronger than prose mentions. */
  explicit: boolean;
}

interface FoundEvidence {
  strength: "strong" | "partial";
  detail: string;
  evidenceIds: string[];
}

const QUALIFIERS = new Set([
  "a",
  "an",
  "the",
  "advanced",
  "basic",
  "beginner",
  "excellent",
  "experience",
  "experienced",
  "expert",
  "familiarity",
  "fluent",
  "good",
  "knowledge",
  "proficient",
  "proficiency",
  "preferred",
  "required",
  "nice",
  "plus",
  "skill",
  "skills",
  "solid",
  "strong",
  "using",
  "with",
  "years",
  "year",
]);

const VENDOR_PREFIXES = new Set([
  "adobe",
  "amazon",
  "atlassian",
  "google",
  "microsoft",
  "oracle",
  "salesforce",
]);

/** Abbreviations that name exactly the same skill, not a related one. */
const CANONICAL_TOKENS: Record<string, string> = {
  js: "javascript",
  ts: "typescript",
  k8s: "kubernetes",
  postgres: "postgresql",
  gcp: "googlecloud",
  "google-cloud": "googlecloud",
  ml: "machinelearning",
  ai: "artificialintelligence",
  ux: "userexperience",
  ui: "userinterface",
  qa: "qualityassurance",
  hr: "humanresources",
  pr: "publicrelations",
};

/**
 * Morphological/synonym groups used only to check that an AI-selected quote
 * actually talks about the same requirement. They never turn one skill into a
 * different skill.
 */
const SYNONYM_GROUPS: string[][] = [
  ["lead", "leads", "led", "leading", "leader", "leaders", "leadership"],
  ["manage", "manages", "managed", "managing", "manager", "managers", "management"],
  ["communicate", "communicates", "communicated", "communication", "communications"],
  ["analyze", "analyzes", "analyzed", "analysed", "analysis", "analyses", "analytical"],
  ["develop", "develops", "developed", "developing", "development", "developer"],
  ["design", "designs", "designed", "designing", "designer"],
  ["plan", "plans", "planned", "planning"],
  ["budget", "budgets", "budgeted", "budgeting"],
  ["negotiate", "negotiated", "negotiating", "negotiation"],
  ["train", "trained", "training", "trainer"],
  ["report", "reports", "reported", "reporting"],
  ["support", "supports", "supported", "supporting"],
  ["operate", "operated", "operating", "operation", "operations", "operational"],
  ["sell", "sells", "sold", "selling", "sales"],
  ["test", "tests", "tested", "testing"],
  ["implement", "implemented", "implementing", "implementation"],
  ["maintain", "maintained", "maintaining", "maintenance"],
  ["supervise", "supervised", "supervising", "supervision", "supervisor"],
  ["coordinate", "coordinated", "coordinating", "coordination"],
  ["present", "presented", "presenting", "presentation"],
  ["write", "wrote", "written", "writing"],
  ["research", "researched", "researching"],
  ["customer", "customers", "client", "clients"],
];

const SYNONYM_INDEX = new Map<string, number>();
SYNONYM_GROUPS.forEach((group, index) => {
  for (const word of group) SYNONYM_INDEX.set(word, index);
});

function canonical(token: string): string {
  return CANONICAL_TOKENS[token] ?? token;
}

function tokens(text: string): string[] {
  return normalize(text)
    .split(" ")
    .map((token) => canonical(token))
    .filter(Boolean);
}

function tokensNameSameSkill(a: string[], b: string[]): boolean {
  if (!a.length || !b.length) return false;
  if (a.join(" ") === b.join(" ")) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (!short.every((token) => long.includes(token))) return false;
  const extra = long.filter((token) => !short.includes(token));
  return extra.every((token) => QUALIFIERS.has(token) || VENDOR_PREFIXES.has(token));
}

function parentheticalTokens(text: string): string[] {
  const matches = [...text.matchAll(/\(([^)]+)\)/g)];
  return tokens(matches.map((match) => match[1] ?? "").join(" "));
}

function mainTokens(text: string): string[] {
  return tokens(text.replace(/\([^)]*\)/g, " "));
}

/** True only when two labels name the same skill (allowing vendor prefixes and aliases). */
export function isSameSkill(left: string, right: string): boolean {
  const leftMain = mainTokens(left);
  const rightMain = mainTokens(right);
  const leftAlias = parentheticalTokens(left);
  const rightAlias = parentheticalTokens(right);

  const pairs: Array<[string[], string[]]> = [
    [leftMain, rightMain],
    [leftAlias, rightMain],
    [leftMain, rightAlias],
    [leftAlias, rightAlias],
  ];
  return pairs.some(([a, b]) => tokensNameSameSkill(a, b));
}

function sameWord(left: string, right: string): boolean {
  if (left === right) return true;
  const a = SYNONYM_INDEX.get(left);
  const b = SYNONYM_INDEX.get(right);
  if (a != null && a === b) return true;
  return left.length >= 4 && right.length >= 4 && left.slice(0, 4) === right.slice(0, 4);
}

/** Does a quote actually discuss the requirement (not merely a related skill)? */
function quoteSupportsRequirement(requirement: string, quote: string): boolean {
  if (!quote.trim()) return false;
  // The quote must contain the whole requirement, not merely one word from it.
  // A quote such as "SQL" must not prove "SQL Server" or "SQL and Python".
  if (containsPhrase(quote, requirement)) return true;

  const wanted = [...new Set(tokenize(requirement).filter((token) => !/^\d+$/.test(token)))];
  if (!wanted.length) return false;
  const available = new Set(tokenize(quote));
  let hits = 0;
  for (const token of wanted) {
    if ([...available].some((candidate) => sameWord(canonical(token), canonical(candidate)))) hits += 1;
  }
  const requiredHits = wanted.length <= 2 ? wanted.length : Math.ceil(wanted.length * 0.6);
  return hits >= requiredHits;
}

function experienceText(item: Profile["experiences"][number]): string {
  return [
    item.jobTitle,
    item.company,
    item.location,
    ...item.responsibilities,
    ...item.achievements,
    ...item.technologies,
  ].join(" ");
}

function educationText(item: Profile["education"][number]): string {
  return [item.qualification, item.fieldOfStudy, item.institution, item.description].join(" ");
}

function projectText(item: Profile["projects"][number]): string {
  return [item.name, item.role, item.description, ...item.technologies, ...item.achievements].join(" ");
}

function certificationText(item: Profile["certifications"][number]): string {
  return [item.name, item.issuer, item.description].join(" ");
}

function evidenceItems(profile: Profile, ar: boolean): ProfileEvidence[] {
  return [
    ...profile.skills.map((item) => ({
      id: item.id,
      kind: "skill" as const,
      text: item.name,
      label: ar ? `مهارة: ${item.name}` : `Skill: ${item.name}`,
      explicit: true,
    })),
    ...profile.languages.map((item) => ({
      id: item.id,
      kind: "language" as const,
      text: item.name,
      label: ar ? `لغة: ${item.name}` : `Language: ${item.name}`,
      explicit: true,
    })),
    ...profile.experiences.map((item) => ({
      id: item.id,
      kind: "experience" as const,
      text: experienceText(item),
      label: [item.company, item.jobTitle].filter(Boolean).join(" — ") || item.company,
      explicit: false,
    })),
    ...profile.education.map((item) => ({
      id: item.id,
      kind: "education" as const,
      text: educationText(item),
      label: [item.institution, item.qualification, item.fieldOfStudy].filter(Boolean).join(" — "),
      explicit: false,
    })),
    ...profile.certifications.map((item) => ({
      id: item.id,
      kind: "certification" as const,
      text: certificationText(item),
      label: item.name,
      explicit: false,
    })),
    ...profile.projects.map((item) => ({
      id: item.id,
      kind: "project" as const,
      text: projectText(item),
      label: item.name,
      explicit: false,
    })),
  ];
}

const REGION_REQUIREMENT =
  /\b(gulf|gcc|middle east|uae|united arab emirates|dubai|abu dhabi|saudi|qatar|kuwait|bahrain|oman)\b/i;
const LEADERSHIP_REQUIREMENT =
  /\b(team management|team leadership|leadership|people management|manage a team|managing teams?|mentor(?:ing)?)\b/i;
const LEADERSHIP_ACTION = /\b(led|lead|leads|leading|managed|manage|manages|mentor(?:ed|ing)?|supervis(?:ed|ing)?)\b/i;

function splitRequirement(label: string): string[] {
  return label
    .split(/\s+(?:and|or|&)\s+|,\s*/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 1);
}

export function createProfileMatcher(profile: Profile, language: ResumeLanguage = "en") {
  const ar = language === "ar";
  const items = evidenceItems(profile, ar);
  const byId = new Map(items.map((item) => [item.id, item]));

  function findSingle(requirement: string): FoundEvidence | null {
    const label = requirement.trim();
    if (!label) return null;

    const explicit = items.find((item) => item.explicit && isSameSkill(item.text, label));
    if (explicit) {
      return { strength: "strong", detail: explicit.label, evidenceIds: [explicit.id] };
    }

    // Prose evidence for people leadership is legitimate, but it can never be
    // upgraded to "confirmed" by a keyword alone.
    if (LEADERSHIP_REQUIREMENT.test(label)) {
      const experience = items.find(
        (item) =>
          item.kind === "experience" &&
          /\bteam\b/i.test(item.text) &&
          LEADERSHIP_ACTION.test(item.text),
      );
      if (experience) {
        return { strength: "partial", detail: experience.label, evidenceIds: [experience.id] };
      }
    }

    if (REGION_REQUIREMENT.test(label)) {
      const experience = items.find(
        (item) => item.kind === "experience" && REGION_REQUIREMENT.test(item.text),
      );
      if (experience) {
        return { strength: "partial", detail: experience.label, evidenceIds: [experience.id] };
      }
      if (REGION_REQUIREMENT.test(profile.personal.location)) {
        return { strength: "partial", detail: profile.personal.location, evidenceIds: [] };
      }
    }

    const prose = items.find((item) => !item.explicit && containsPhrase(item.text, label));
    if (prose) {
      return { strength: "partial", detail: prose.label, evidenceIds: [prose.id] };
    }

    // The personal summary is self-described prose, so it is partial evidence
    // but has no profile item id to link to.
    if (containsPhrase(profile.personal.summary, label)) {
      return {
        strength: "partial",
        detail: ar ? "الملخص المهني" : "Professional summary",
        evidenceIds: [],
      };
    }
    return null;
  }

  function find(requirement: string): FoundEvidence | null {
    const direct = findSingle(requirement);
    if (direct) return direct;

    // Compound requirements such as "WMS and ERP systems" are matched part by
    // part. A missing part keeps the overall result at "partial" (or missing),
    // never "confirmed".
    const parts = splitRequirement(requirement);
    if (parts.length > 1) {
      const found = parts
        .map((part) => findSingle(part))
        .filter((item): item is FoundEvidence => Boolean(item));
      if (found.length) {
        const strength =
          found.length === parts.length && found.every((item) => item.strength === "strong")
            ? "strong"
            : "partial";
        return {
          strength,
          detail: [...new Set(found.map((item) => item.detail).filter(Boolean))].join(" · "),
          evidenceIds: [...new Set(found.flatMap((item) => item.evidenceIds))],
        };
      }
    }

    return null;
  }

  function validateAI(requirement: string, match: AIMatch): FoundEvidence | null {
    if (match.strength !== "confirmed" && match.strength !== "partial") return null;
    if (!match.evidence.length) return null;

    const accepted: ProfileEvidence[] = [];
    for (const evidence of match.evidence) {
      const item = byId.get(evidence.id);
      const quote = evidence.quote.trim();
      if (!item || !quote) continue;
      if (!normalize(item.text).includes(normalize(quote))) continue;
      if (!quoteSupportsRequirement(requirement, quote)) continue;
      accepted.push(item);
    }
    if (!accepted.length) return null;

    // A prose mention can support "partial"; only an explicitly listed skill
    // or language can support "confirmed".
    const explicit = accepted.every((item) => item.explicit);
    const strength = match.strength === "confirmed" && explicit ? "strong" : "partial";
    return {
      strength,
      detail: accepted[0]?.label ?? "",
      evidenceIds: [...new Set(accepted.map((item) => item.id))],
    };
  }

  return { find, validateAI, items };
}

export function findEvidence(
  profile: Profile,
  requirement: string,
  language: ResumeLanguage = "en",
): FoundEvidence | null {
  return createProfileMatcher(profile, language).find(requirement);
}

const UNVERIFIABLE_PATTERNS: RegExp[] = [
  /\b(security clearance|clearance|work authori[sz]ation|authori[sz]ed to work|right to work|work permit|visa|citizenship)\b/i,
  /\b(background check|drug test|credit check|reference check)\b/i,
  /\b(driver'?s licen[cs]e|own vehicle|own car)\b/i,
  /\b(willing to travel|travel requirement|relocat(e|ion)|on-call|shift work|night shift|overtime)\b/i,
  /\b(available immediately|availability|start date|notice period)\b/i,
  /\b(physically (fit|able)|physical requirements|lifting)\b/i,
  /(تصريح عمل|إقامة|اقامة|جنسية|تأشيرة|تاشيرة|رخصة قيادة|فحص جنائي|فحص أمني|خلفية أمنية|نقل السكن|الانتقال|سفر|دوام ليلي|عمل إضافي|مباشرة فورية|تاريخ البدء)/i,
];

export function isUnverifiableRequirement(requirement: string): boolean {
  return UNVERIFIABLE_PATTERNS.some((pattern) => pattern.test(requirement));
}

function isYearsRequirement(label: string): boolean {
  return /\b\d+\s*\+?\s*(?:years?|yrs?)\b/i.test(label);
}

function isEducationRequirement(label: string): boolean {
  return /\b(bachelor|bachelors|master|masters|phd|doctorate|degree|diploma|bsc|msc|mba|undergraduate)\b/i.test(
    label,
  );
}

function isLanguageRequirement(label: string, languages: string[]): boolean {
  if (!languages.length) return false;
  const cleaned = normalize(
    label.replace(/\b(fluent|fluency|language|languages|and|or|both|native|professional|working|spoken|written)\b/gi, " "),
  );
  const remaining = cleaned.split(" ").filter(Boolean);
  if (!remaining.length) return false;
  return remaining.every((token) =>
    languages.some((language) => normalize(language).split(" ").includes(token)),
  );
}

function monthFrom(value: string, fallback: number): number | null {
  const match = /^(\d{4})(?:-(\d{1,2}))?/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : 1;
  if (!Number.isFinite(year) || year < 1950 || year > 2100) return null;
  if (!Number.isFinite(month) || month < 1 || month > 12) return fallback;
  return year * 12 + (month - 1);
}

/** Total years covered by dated roles, counting overlapping roles once. */
export function estimateExperienceYears(profile: Profile, now = new Date()): number | null {
  const nowMonths = now.getFullYear() * 12 + now.getMonth();
  const intervals: Array<[number, number]> = [];
  for (const item of profile.experiences) {
    const start = monthFrom(item.startDate, 0);
    if (start == null) continue;
    const end = item.isCurrent || !item.endDate.trim() ? nowMonths : monthFrom(item.endDate, start);
    if (end == null || end < start) continue;
    // Conservative: do not add a month, so the estimate never overstates tenure.
    intervals.push([start, end]);
  }
  if (!intervals.length) return null;

  intervals.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [currentStart, currentEnd] = intervals[0]!;
  for (const [start, end] of intervals.slice(1)) {
    if (start <= currentEnd) {
      currentEnd = Math.max(currentEnd, end);
    } else {
      total += currentEnd - currentStart;
      currentStart = start;
      currentEnd = end;
    }
  }
  total += currentEnd - currentStart;
  return Math.round((total / 12) * 10) / 10;
}

function educationLevel(text: string): number | null {
  if (/\b(phd|doctorate|doctoral|دكتوراه)\b/i.test(text)) return 4;
  if (/\b(master|masters|msc|mba|ماجستير)\b/i.test(text)) return 3;
  if (/\b(bachelor|bachelors|bsc|b\.?a\.?|b\.?s\.?|undergraduate|بكالوريوس)\b/i.test(text)) return 2;
  if (/\b(diploma|associate|vocational|دبلوم)\b/i.test(text)) return 1;
  return null;
}

function profileEducationLevel(profile: Profile): number | null {
  let level: number | null = null;
  for (const item of profile.education) {
    const current = educationLevel([item.qualification, item.fieldOfStudy, item.kind].join(" "));
    if (current != null && (level == null || current > level)) level = current;
  }
  return level;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function keywordCoverage(text: string, keywords: string[]): number {
  if (!keywords.length) return 0;
  let hits = 0;
  for (const keyword of keywords) if (containsPhrase(text, keyword)) hits += 1;
  return hits / keywords.length;
}

function pushItem(target: MatchItem[], item: MatchItem): void {
  if (!target.some((existing) => normalize(existing.label) === normalize(item.label))) {
    target.push(item);
  }
}

export interface ComputeMatchOptions {
  language?: ResumeLanguage;
  aiMatches?: AIMatch[];
}

/**
 * Deterministic validation/merge of AI match proposals.
 *
 * AI can only ADD evidence when it supplies a quote that exists verbatim in a
 * real profile item and talks about the requirement. It can never upgrade a
 * partial deterministic match to confirmed, and it can never turn a related
 * skill into a match.
 */
export function computeMatch(
  profile: Profile,
  analysis: JobAnalysis,
  options: ComputeMatchOptions = {},
): MatchAnalysis {
  const language = options.language ?? "en";
  const ar = language === "ar";
  const matcher = createProfileMatcher(profile, language);
  const requirements: MatchRequirement[] = buildMatchRequirements(analysis).filter((requirement) => {
    // Years, education and language have dedicated checks below. Keeping the
    // raw compound phrases as well produces contradictory "confirmed + gap"
    // output, so remove the duplicates before matching.
    if (analysis.requiredYears != null && isYearsRequirement(requirement.label)) return false;
    if (analysis.education.length && isEducationRequirement(requirement.label)) return false;
    if (isLanguageRequirement(requirement.label, analysis.languageRequirements)) return false;
    return true;
  });
  const aiByIndex = new Map((options.aiMatches ?? []).map((match) => [match.index, match]));

  const strengths: MatchItem[] = [];
  const missing: MatchItem[] = [];
  const unverified: MatchItem[] = [];
  const requiredItems: MatchItem[] = [];
  const preferredItems: MatchItem[] = [];

  for (const requirement of requirements) {
    let item: MatchItem;
    const local = matcher.find(requirement.label);
    if (local) {
      item = {
        label: requirement.label,
        detail: local.detail,
        strength: local.strength,
        evidenceIds: local.evidenceIds,
      };
    } else {
      const ai = aiByIndex.get(requirement.index);
      const validated = ai ? matcher.validateAI(requirement.label, ai) : null;
      if (validated) {
        item = {
          label: requirement.label,
          detail: validated.detail,
          strength: validated.strength,
          evidenceIds: validated.evidenceIds,
        };
      } else if (isUnverifiableRequirement(requirement.label)) {
        item = {
          label: requirement.label,
          detail: ar
            ? "لا يمكن التحقق منه من الملف — أكّده بنفسك"
            : "Cannot be verified from a profile — confirm manually",
          strength: "unverified",
        };
      } else {
        item = {
          label: requirement.label,
          detail: ar ? "لا يوجد دليل في ملفك" : "No evidence in your profile",
          strength: "missing",
        };
      }
    }

    const bucket = item.strength === "missing" ? missing : item.strength === "unverified" ? unverified : strengths;
    pushItem(bucket, item);
    pushItem(requirement.kind === "required" ? requiredItems : preferredItems, item);
  }

  let yearsItem: MatchItem | null = null;
  if (analysis.requiredYears != null) {
    const years = estimateExperienceYears(profile);
    const label = ar
      ? `${analysis.requiredYears}+ سنوات خبرة`
      : `${analysis.requiredYears}+ years of experience`;
    if (years == null) {
      yearsItem = {
        label,
        detail: ar
          ? "لا توجد تواريخ خبرة كافية للتحقق"
          : "No dated experience is available to verify this",
        strength: "unverified",
      };
      pushItem(unverified, yearsItem);
    } else if (years >= analysis.requiredYears) {
      yearsItem = {
        label,
        detail: ar
          ? `تشير التواريخ إلى ${years} سنة`
          : `Your dates indicate ${years} years`,
        strength: "strong",
      };
      pushItem(strengths, yearsItem);
    } else {
      yearsItem = {
        label,
        detail: ar
          ? `تشير التواريخ إلى ${years} سنة فقط`
          : `Your dates indicate only ${years} years`,
        strength: "missing",
      };
      pushItem(missing, yearsItem);
    }
    pushItem(requiredItems, yearsItem);
  }

  let educationItem: MatchItem | null = null;
  if (analysis.education.length) {
    const requirementText = analysis.education.join(" ");
    const requiredLevel = educationLevel(requirementText);
    const currentLevel = profileEducationLevel(profile);
    const equivalent = /\b(or equivalent|equivalent experience|أو ما يعادلها)\b/i.test(requirementText);
    const label = ar ? "المؤهل التعليمي" : "Education requirement";

    if (!profile.education.length && !(equivalent && profile.experiences.length)) {
      educationItem = {
        label,
        detail: ar ? "لا يوجد مؤهل تعليمي في ملفك" : "No education entry in your profile",
        strength: "missing",
      };
      pushItem(missing, educationItem);
    } else if (requiredLevel != null && currentLevel != null && currentLevel < requiredLevel) {
      educationItem = {
        label,
        detail: ar
          ? "المؤهل المسجل أدنى من المطلوب"
          : "Your recorded qualification is below the stated level",
        strength: "missing",
      };
      pushItem(missing, educationItem);
    } else {
      const entry = profile.education[0];
      educationItem = {
        label,
        detail: entry
          ? [entry.qualification, entry.fieldOfStudy, entry.institution].filter(Boolean).join(" — ")
          : ar
            ? "الخبرة العملية تغطي هذا الشرط"
            : "Your experience covers this requirement",
        strength: requiredLevel != null && currentLevel != null ? "strong" : "partial",
      };
      pushItem(strengths, educationItem);
    }
    pushItem(requiredItems, educationItem);
  }

  const languageItems: MatchItem[] = [];
  for (const requirement of analysis.languageRequirements) {
    const found = profile.languages.find(
      (item) =>
        isSameSkill(item.name, requirement) ||
        containsPhrase(item.name, requirement) ||
        containsPhrase(requirement, item.name),
    );
    const item: MatchItem = found
      ? {
          label: requirement,
          detail: ar ? `لغة: ${found.name}` : `Language: ${found.name}`,
          strength: "strong",
          evidenceIds: [found.id],
        }
      : {
          label: requirement,
          detail: ar ? "اللغة غير مذكورة في ملفك" : "Language is not listed in your profile",
          strength: "missing",
        };
    languageItems.push(item);
    pushItem(item.strength === "missing" ? missing : strengths, item);
    pushItem(requiredItems, item);
  }

  const matchedInProfile = strengths.filter((item) => item.strength !== "missing");
  const relevantSkills = profile.skills
    .filter((skill) =>
      matchedInProfile.some((item) => isSameSkill(item.label, skill.name) || containsPhrase(item.label, skill.name)),
    )
    .map((skill) => skill.name)
    .slice(0, 12);

  const evidencedExperienceIds = matchedInProfile.flatMap((item) =>
    (item.evidenceIds ?? []).filter((id) => profile.experiences.some((experience) => experience.id === id)),
  );
  const scoredExperiences = profile.experiences
    .map((item) => ({ id: item.id, score: keywordCoverage(experienceText(item), analysis.keywords) }))
    .sort((a, b) => b.score - a.score);
  const relevantExperienceIds = [
    ...new Set([
      ...evidencedExperienceIds,
      ...scoredExperiences.filter((item) => item.score > 0).map((item) => item.id),
      ...(evidencedExperienceIds.length ? [] : scoredExperiences.slice(0, 2).map((item) => item.id)),
    ]),
  ].slice(0, 3);

  const evidencedProjectIds = matchedInProfile.flatMap((item) =>
    (item.evidenceIds ?? []).filter((id) => profile.projects.some((project) => project.id === id)),
  );
  const scoredProjects = profile.projects
    .map((item) => ({ id: item.id, score: keywordCoverage(projectText(item), analysis.keywords) }))
    .sort((a, b) => b.score - a.score);
  const relevantProjectIds = [
    ...new Set([
      ...evidencedProjectIds,
      ...scoredProjects.filter((item) => item.score > 0).map((item) => item.id),
    ]),
  ].slice(0, 2);

  function coverage(items: MatchItem[]): number {
    const evaluable = items.filter((item) => item.strength !== "unverified");
    if (!evaluable.length) return 0.5;
    const points = evaluable.reduce((sum, item) => sum + (item.strength === "strong" ? 1 : 0.5), 0);
    return points / evaluable.length;
  }

  const yearsScore =
    analysis.requiredYears == null
      ? 0.5
      : yearsItem?.strength === "strong"
        ? 1
        : yearsItem?.strength === "partial" || yearsItem?.strength === "unverified"
          ? 0.5
          : 0;
  const educationScore =
    !analysis.education.length
      ? 0.5
      : educationItem?.strength === "strong"
        ? 1
        : educationItem?.strength === "partial" || educationItem?.strength === "unverified"
          ? 0.5
          : 0;
  const languageScore = languageItems.length ? coverage(languageItems) : 0.5;
  const relevance = relevantExperienceIds.length ? 1 : 0;

  const score = Math.round(
    clamp(
      coverage(requiredItems) * 55 +
        coverage(preferredItems) * 10 +
        yearsScore * 10 +
        educationScore * 7 +
        languageScore * 6 +
        relevance * 12,
      4,
      98,
    ),
  );

  const totalRequired = requiredItems.length;
  const strongCount = requiredItems.filter((item) => item.strength === "strong").length;
  const partialCount = requiredItems.filter((item) => item.strength === "partial").length;
  const missingCount = requiredItems.filter((item) => item.strength === "missing").length;
  const unverifiedCount = requiredItems.filter((item) => item.strength === "unverified").length;
  const role = analysis.jobTitle || (ar ? "هذه الوظيفة" : "This role");
  const company = analysis.company ? (ar ? ` في ${analysis.company}` : ` at ${analysis.company}`) : "";

  const summary = ar
    ? `${role}${company}. يؤكد ملفك ${strongCount} من ${totalRequired} متطلبًا أساسيًا${partialCount ? ` ويدعم ${partialCount} جزئيًا` : ""}${missingCount ? `، ويفتقد ${missingCount}` : ""}${unverifiedCount ? `، ويحتاج ${unverifiedCount} إلى تأكيد يدوي` : ""}.`
    : `${role}${company}. Your profile confirms ${strongCount} of ${totalRequired} core requirements${partialCount ? `, supports ${partialCount} partially` : ""}${missingCount ? `, and misses ${missingCount}` : ""}${unverifiedCount ? `, with ${unverifiedCount} needing manual confirmation` : ""}.`;

  const recommendations: string[] = [];
  if (strengths.length) {
    recommendations.push(
      ar
        ? `أبرز هذه الأدلة في الملخص وأول نقطتين لكل خبرة: ${strengths.slice(0, 4).map((item) => item.label).join("، ")}.`
        : `Lead with this evidence in your summary and first bullets: ${strengths.slice(0, 4).map((item) => item.label).join(", ")}.`,
    );
  }
  if (relevantExperienceIds.length) {
    recommendations.push(
      ar
        ? "قدّم الخبرات الأكثر صلة أولًا، وقلّص التفاصيل غير المرتبطة بالوظيفة."
        : "Put the most relevant roles first and trim detail unrelated to this job.",
    );
  }
  if (missing.length) {
    recommendations.push(
      ar
        ? "لا تدّعِ أي متطلب غير موجود في ملفك. اذكر مثالًا صادقًا أو اتركه."
        : "Do not claim any missing requirement. Offer a truthful example if you have one, otherwise leave it out.",
    );
  }
  if (unverified.length) {
    recommendations.push(
      ar
        ? `أكّد هذه النقاط بنفسك قبل التقديم: ${unverified.slice(0, 3).map((item) => item.label).join("، ")}.`
        : `Confirm these yourself before applying: ${unverified.slice(0, 3).map((item) => item.label).join(", ")}.`,
    );
  }

  const weaknesses: string[] = [];
  if (missing.length) {
    weaknesses.push(
      ar
        ? `${missing.length} متطلبًا بلا دليل في ملفك.`
        : `${missing.length} requirements have no evidence in your profile.`,
    );
  }
  if (unverified.length) {
    weaknesses.push(
      ar
        ? `${unverified.length} متطلبًا لا يمكن التحقق منه من الملف.`
        : `${unverified.length} requirements cannot be verified from a profile.`,
    );
  }
  if (analysis.requiredYears != null && yearsItem?.strength === "missing") {
    weaknesses.push(
      ar
        ? `تطلب الوظيفة ${analysis.requiredYears} سنوات خبرة؛ تحقق أن تاريخ خبرتك يوضح ذلك بصدق.`
        : `The role asks for ${analysis.requiredYears} years; make sure your experience dates genuinely show that.`,
    );
  }
  if (!analysis.languageRequirements.length && profile.languages.length) {
    weaknesses.push(
      ar ? "لم تُذكر متطلبات اللغة بوضوح في الإعلان." : "Language requirements are not explicit in the posting.",
    );
  }

  return {
    score,
    summary,
    strengths: strengths.slice(0, 20),
    missing: missing.slice(0, 20),
    unverified: unverified.slice(0, 12),
    relevantExperienceIds,
    relevantProjectIds,
    relevantSkills,
    recommendations,
    weaknesses,
  };
}

export function toStrength(grade: AIGrade): MatchStrength {
  if (grade === "confirmed") return "strong";
  if (grade === "partial") return "partial";
  if (grade === "unverified") return "unverified";
  return "missing";
}
