import type { ImportedCvDraft } from "@/types/analysis";
import type {
  Certification,
  Education,
  Experience,
  Language,
  Profile,
  Project,
  Skill,
  SkillCategory,
} from "@/types/profile";
import { newId } from "@/lib/db/helpers";
import { normalize, knownSkillPhrases } from "@/lib/local/text";
import {
  detectSectionHeading,
  isInstructionOrPrompt,
  looksLikeCertification,
  PROFILE_SECTION_KEYS,
  UNCLASSIFIED_SECTION_KEYS,
  type SectionKey,
} from "@/lib/import/sections";

const BULLET_RE = /^[\s•·*\-–—▪◦]\s*/;

function splitBlocks(lines: string[]): string[][] {
  const blocks: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (current.length) blocks.push(current);
      current = [];
      continue;
    }
    const bullet = BULLET_RE.test(line);
    const dateRange = /((?:19|20)\d{2}|present|current|الحالي)\s*[–—-]\s*((?:19|20)\d{2}|present|current|الحالي)/i.test(trimmed);
    if (current.length && !bullet && dateRange) {
      blocks.push(current);
      current = [];
    }
    current.push(trimmed.replace(BULLET_RE, ""));
  }
  if (current.length) blocks.push(current);
  return blocks;
}

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
  january: "01", february: "02", march: "03", april: "04", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
  يناير: "01", فبراير: "02", مارس: "03", أبريل: "04", ابريل: "04", مايو: "05", يونيو: "06",
  يوليو: "07", أغسطس: "08", اغسطس: "08", سبتمبر: "09", أكتوبر: "10", اكتوبر: "10", نوفمبر: "11", ديسمبر: "12",
};

function parseDate(value: string): string {
  const cleaned = value.trim();
  if (!cleaned) return "";
  if (/present|current|الحالي|حتى الآن/i.test(cleaned)) return "";
  const iso = /((?:19|20)\d{2})-(\d{1,2})/.exec(cleaned);
  if (iso) {
    const month = Number(iso[2]);
    // Never store an impossible month (2026-13); leave it blank for review
    // instead of inventing a different month.
    return month >= 1 && month <= 12 ? `${iso[1]}-${iso[2]!.padStart(2, "0")}` : "";
  }
  const slash = /^(\d{1,2})\/((?:19|20)\d{2})$/.exec(cleaned);
  if (slash) {
    const month = Number(slash[1]);
    return month >= 1 && month <= 12 ? `${slash[2]}-${slash[1]!.padStart(2, "0")}` : "";
  }
  const monthYear = /([A-Za-z\u0600-\u06FF]+)\s+((?:19|20)\d{2})/.exec(cleaned);
  if (monthYear) {
    const month = MONTHS[monthYear[1]!.toLowerCase()];
    if (month) return `${monthYear[2]}-${month}`;
  }
  const year = /((?:19|20)\d{2})/.exec(cleaned);
  return year ? `${year[1]}-01` : "";
}

interface ParsedRange {
  start: string;
  end: string;
  current: boolean;
  consumed: string;
}

function extractDateRange(line: string): ParsedRange {
  const range =
    /((?:19|20)\d{2}-\d{1,2}|\d{1,2}\/(?:19|20)\d{2}|(?:[A-Za-z\u0600-\u06FF]+\s+)?(?:19|20)\d{2})\s*(?:[–—\-]|to|until|إلى|حتى)\s*((?:19|20)\d{2}-\d{1,2}|\d{1,2}\/(?:19|20)\d{2}|(?:[A-Za-z\u0600-\u06FF]+\s+)?(?:19|20)\d{2}|present|current|now|الحالي|حتى الآن)/i.exec(
      line,
    );
  if (range) {
    return {
      start: parseDate(range[1]!),
      end: /present|current|now|الحالي|حتى الآن/i.test(range[2]!) ? "" : parseDate(range[2]!),
      current: /present|current|now|الحالي|حتى الآن/i.test(range[2]!),
      consumed: range[0],
    };
  }
  const single = /((?:19|20)\d{2})/.exec(line);
  return { start: single ? `${single[1]}-01` : "", end: "", current: false, consumed: single?.[0] ?? "" };
}

const SOFT_CUES = /(communication|leadership|teamwork|problem solving|time management|customer service|negotiation|adaptab|التواصل|القيادة|العمل الجماعي|حل المشكلات|إدارة الوقت)/i;
const LANGUAGE_NAMES = /^(arabic|english|french|spanish|german|italian|portuguese|russian|chinese|japanese|korean|turkish|hindi|urdu|dutch|polish|persian|العربية|الإنجليزية|الفرنسية|الألمانية|الإيطالية|الإسبانية|التركية|الروسية|الصينية|اليابانية|الفارسية|الأردية)/i;

const EMPLOYMENT_CUES = /(شركة|مؤسسة|منظمة|عمل حر|مستقل|عملت|وظيفة|منصب|company|inc\.?|llc|ltd\.?|corp\.?|gmbh|at\s|freelance|self-employed|consultant|internship|متطوع|تدريب عملي)/i;

function detectCategory(value: string): SkillCategory {
  if (SOFT_CUES.test(value)) return "soft";
  if (knownSkillPhrases.some((skill) => normalize(value).includes(normalize(skill)))) {
    return /excel|word|powerpoint|sap|salesforce|figma|photoshop|autocad|quickbooks|power bi|jira|asana/i.test(value)
      ? "tool"
      : "technical";
  }
  return "technical";
}

function splitSkills(text: string): string[] {
  return text
    .split(/[,;|•·\n]|\s+\/\s+/)
    .map((item) => item.replace(/^[\s\-–—]+/, "").trim())
    .filter((item) => item.length > 1 && item.length < 60 && !/^(skills?|المهارات)$/i.test(item));
}

interface ExperienceBlockResult {
  experience: Partial<Experience> | null;
  unclassified: string[];
}

function parseExperienceBlock(block: string[]): ExperienceBlockResult {
  const unclassified: string[] = [];
  if (!block.length) return { experience: null, unclassified };
  const header = block[0]!;
  // A range whose start month is impossible (2020-13) has start "" but a
  // real end date; keying only on start dropped the whole range.
  const dateLine = block
    .slice(0, 3)
    .find((line) => {
      const range = extractDateRange(line);
      return range.start || range.end;
    });
  const dates = dateLine ? extractDateRange(dateLine) : null;
  const bulletStart = dates?.consumed ? block.indexOf(dateLine!) + 1 : 1;
  let title = header;
  let company = "";
  if (/\s+[|@–—]\s+|,\s+/.test(header)) {
    const [left, ...rest] = header.split(/\s+[|@–—]\s+|,\s+/);
    title = left?.trim() ?? header;
    company = rest.join(" — ").trim();
  }
  if (!company) {
    const next = block[1];
    if (next && !BULLET_RE.test(next) && next.length < 70 && !/^\d/.test(next) && !dates?.start) {
      company = next;
    }
  }

  const hasTitleOrCompany = Boolean(title && company);
  const hasDates = Boolean(dates?.start || dates?.current);
  const looksLikeEmployment = EMPLOYMENT_CUES.test(block.join(" "));

  // A block without a role, employer, date or employment signal is ambiguous.
  // Rather than invent an employer (which would misclassify a project as a
  // job), keep it for manual review.
  if (!hasTitleOrCompany && !hasDates && !looksLikeEmployment) {
    unclassified.push(...block);
    return { experience: null, unclassified };
  }

  const body = block.slice(bulletStart).filter((line) => line !== company && !extractDateRange(line).consumed);
  const bullets = body.map((line) => line.replace(/^[\s•·\-–—]+/, "").trim()).filter((line) => line.length > 3);
  const techLine = bullets.find((line) => /^(technologies|tools|stack|tech|الأدوات|التقنيات)\s*[:\-]/i.test(line));
  const technologies = techLine
    ? techLine.replace(/^(technologies|tools|stack|tech|الأدوات|التقنيات)\s*[:\-]\s*/i, "").split(/[,;|]/).map((t) => t.trim()).filter(Boolean)
    : [];

  return {
    unclassified,
    experience: {
      company: company.replace(/[|–—]$/, "").trim(),
      jobTitle: title.trim(),
      location: "",
      startDate: dates?.start ?? "",
      endDate: dates?.end ?? "",
      isCurrent: dates?.current ?? false,
      responsibilities: bullets.filter((line) => line !== techLine),
      achievements: [],
      technologies,
    },
  };
}

const DEGREE_CUES = /(bachelor|master|phd|doctorate|diploma|degree|b\.?sc|m\.?sc|mba|بكالوريوس|ماجستير|دكتوراه|دبلوم|ليسانس)/i;
const SECONDARY_CUES = /(high school|secondary|شهادة الثانوية|الثانوية العامة|ثانوية|التوجيهي|شهادة التوجيهي)/i;
const INSTITUTION_CUES = /(university|college|institute|school|academy|جامعة|كلية|معهد|مدرسة|أكاديمية)/i;

interface EducationBlockResult {
  education: Partial<Education> | null;
  unclassified: string[];
}

function parseEducationBlock(block: string[]): EducationBlockResult {
  const unclassified: string[] = [];
  if (!block.length) return { education: null, unclassified };
  const header = block[0] ?? "";
  const joined = block.join(" ");
  const dates = extractDateRange(block.slice(0, 2).join(" "));

  const degree = block.find((line) => DEGREE_CUES.test(line)) ?? "";
  const secondary = block.find((line) => SECONDARY_CUES.test(line)) ?? "";
  const institution = block.find((line) => INSTITUTION_CUES.test(line)) ?? "";

  // An education entry must have a qualification/degree/secondary cue or an
  // institution; a bare date or a stray line is not education.
  if (!degree && !secondary && !institution && !dates.start && !dates.end) {
    unclassified.push(...block);
    return { education: null, unclassified };
  }

  const qualification = secondary || degree;
  const kind = /phd|doctorate|دكتوراه/i.test(qualification)
    ? "degree"
    : /bachelor|master|mba|بكالوريوس|ماجستير|ليسانس|b\.?sc|m\.?sc/i.test(qualification)
      ? "degree"
      : /diploma|دبلوم/i.test(qualification)
        ? "vocational"
        : secondary
          ? "secondary"
          : "other";

  return {
    unclassified,
    education: {
      institution: institution || header,
      qualification,
      fieldOfStudy: "",
      kind: kind as Education["kind"],
      startDate: dates.start,
      endDate: dates.end,
      description: joined.slice(0, 400),
    },
  };
}

/** Extract contact details, scoping personal URLs to the header/contact area. */
function extractContact(rawText: string, headerLines: string[]): {
  fullName: string;
  professionalTitle: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  portfolio: string;
  website: string;
} {
  const email = rawText.match(/[\w.+-]+@[\w-]+\.[\w.]{2,}/)?.[0] ?? "";
  const phone = rawText.match(/(?:\+?\d[\d\s().-]{7,}\d)/)?.[0]?.trim() ?? "";
  const linkedin = rawText.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/[\w/%-]+/i)?.[0]?.trim() ?? "";
  const github = rawText.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+/i)?.[0]?.trim() ?? "";

  const headerText = headerLines.join("\n");
  const urls = headerText.match(/https?:\/\/[^\s)]+/gi) ?? [];
  const personalUrls = urls.filter((url) => !/linkedin|github/i.test(url));

  const nonEmpty = headerLines.map((line) => line.trim()).filter(Boolean);
  const nameCandidate = nonEmpty
    .map((line) => line.replace(/^(cv|resume|curriculum vitae|السيرة الذاتية)\s*[:\-]?/i, "").trim())
    .find((line) => line.length > 2 && line.length < 60 && !line.includes("@") && !/\d{4}/.test(line) && !/https?:/i.test(line));
  const titleCandidate = nonEmpty
    .slice(1, 5)
    .find(
      (line) =>
        line.length > 2 &&
        line.length < 80 &&
        line !== nameCandidate &&
        !line.includes("@") &&
        !/\d{3}/.test(line) &&
        !/https?:/i.test(line),
    );

  return {
    fullName: nameCandidate ?? "",
    professionalTitle: titleCandidate ?? "",
    email,
    phone,
    location: "",
    linkedin,
    github,
    portfolio: personalUrls[0] ?? "",
    website: personalUrls[1] ?? "",
  };
}

/**
 * Local CV parser. It is intentionally conservative: it only lifts text that is
 * present, and the import screen requires explicit approval of every item.
 * Content under unrecognized, non-profile headings (missing-information
 * reminders, AI instructions, interests) is preserved in `unclassified` and
 * never silently folded into a profile field.
 */
export function parseCvLocally(rawText: string, fileName: string, fileType: ImportedCvDraft["fileType"]): ImportedCvDraft {
  const lines = rawText.split(/\r?\n/);
  const notes: string[] = [];

  // ---- Section detection -------------------------------------------------
  const sections: Record<string, string[]> = {};
  let current = "header";
  let seenHeading = false;
  let previousBlank = true;

  for (const raw of lines) {
    const trimmed = raw.trim();
    const heading = trimmed ? detectSectionHeading(trimmed) : null;

    if (heading) {
      current = heading.key;
      seenHeading = true;
      sections[current] = sections[current] ?? [];
      previousBlank = false;
      continue;
    }

    if (!trimmed) {
      previousBlank = true;
      continue;
    }

    // A short, standalone line after a blank line that we cannot recognize is
    // treated as an unknown heading. This keeps its body out of the previous
    // recognized section (the original bug), without disturbing the header
    // block that precedes any section.
    const looksLikeUnknownHeading =
      seenHeading &&
      previousBlank &&
      trimmed.length <= 60 &&
      trimmed.split(/\s+/).length <= 6 &&
      !BULLET_RE.test(raw) &&
      !isInstructionOrPrompt(trimmed) &&
      !/[؟?.،]$/.test(trimmed) &&
      !/\d/.test(trimmed) &&
      !/https?:/i.test(trimmed);

    if (looksLikeUnknownHeading) {
      current = "other";
      previousBlank = false;
      sections[current] = sections[current] ?? [];
      continue;
    }

    sections[current] = sections[current] ?? [];
    sections[current]!.push(raw);
    previousBlank = false;
  }

  const headerLines = sections.header ?? [];
  const contact = extractContact(rawText, headerLines);
  const summary = sections.summary?.join(" ").trim() ?? "";

  // ---- Experience --------------------------------------------------------
  const experiences: Array<Partial<Experience>> = [];
  const unclassified: string[] = [];
  if (sections.experience?.length) {
    for (const block of splitBlocks(sections.experience)) {
      const { experience, unclassified: leftovers } = parseExperienceBlock(block);
      if (experience) experiences.push(experience);
      unclassified.push(...leftovers);
    }
  }
  if (!experiences.length && sections.experience?.length) {
    notes.push("No clearly formatted experience entries were detected; ambiguous lines were kept for review.");
  }

  // ---- Education ---------------------------------------------------------
  const education: Array<Partial<Education>> = [];
  if (sections.education?.length) {
    for (const block of splitBlocks(sections.education)) {
      const { education: entry, unclassified: leftovers } = parseEducationBlock(block);
      if (entry) education.push(entry);
      unclassified.push(...leftovers);
    }
  }

  // ---- Certifications ----------------------------------------------------
  const certifications: Array<Partial<Certification>> = [];
  if (sections.certifications?.length) {
    for (const line of sectionBlocks(sections.certifications)) {
      if (!looksLikeCertification(line)) {
        unclassified.push(line);
        continue;
      }
      const dates = extractDateRange(line);
      let name = line.replace(dates.consumed, "").replace(/[\s|,–—:-]+$/, "").trim();
      let issuer = "";
      const split = name.split(/\s*[|–—]\s*/);
      if (split.length > 1) {
        name = split[0]!.trim();
        issuer = split.slice(1).join(" — ").trim();
      }
      if (!name) continue;
      certifications.push({
        name,
        issuer,
        issueDate: dates.start,
        credentialUrl: /https?:\/\/\S+/.exec(line)?.[0] ?? "",
        description: "",
      });
    }
  }

  // ---- Skills ------------------------------------------------------------
  const skills: Array<Partial<Skill>> = [];
  if (sections.skills?.length) {
    const values = splitSkills(sections.skills.join(", ")).filter((value) => !isInstructionOrPrompt(value));
    for (const value of values.slice(0, 40)) {
      skills.push({ name: value, category: detectCategory(value), proficiency: "intermediate", years: null });
    }
  }

  // ---- Projects ----------------------------------------------------------
  const projects: Array<Partial<Project>> = [];
  if (sections.projects?.length) {
    for (const block of splitBlocks(sections.projects)) {
      const header = block[0] ?? "";
      const [namePart, ...rest] = header.split(/\s*[|–—]\s*/);
      const name = namePart?.trim() ?? "";
      if (!name) continue;
      projects.push({
        name,
        role: rest.join(" — ").trim(),
        description: block.slice(1).join(" ").slice(0, 600),
        technologies: [],
        achievements: [],
        projectUrl: /https?:\/\/\S+/.exec(header)?.[0] ?? "",
        repoUrl: /https?:\/\/github\.com\/\S+/.exec(block.join(" "))?.[0] ?? "",
      });
    }
  }

  // ---- Languages ---------------------------------------------------------
  const languages: Array<Partial<Language>> = [];
  if (sections.languages?.length) {
    for (const line of splitSkills(sections.languages.join(", "))) {
      const match = LANGUAGE_NAMES.exec(line);
      if (match) {
        const proficiency = /native|fluent|لغة أم|بطلاقة/i.test(line)
          ? "native"
          : /advanced|متقدم/i.test(line)
            ? "advanced"
            : /beginner|مبتدئ/i.test(line)
              ? "beginner"
              : "intermediate";
        languages.push({ name: match[1]!, proficiency: proficiency as Language["proficiency"] });
      }
    }
  }

  // ---- Unclassified (preserved for review) -------------------------------
  for (const key of Object.keys(sections)) {
    if (key === "header" || key === "summary") continue;
    if (PROFILE_SECTION_KEYS.has(key)) continue;
    if (UNCLASSIFIED_SECTION_KEYS.has(key as SectionKey) || key === "other") {
      for (const line of sections[key]!) {
        const cleaned = line.replace(BULLET_RE, "").trim();
        if (cleaned) unclassified.push(cleaned);
      }
    }
  }

  if (!contactsFound(contact.email, contact.phone)) {
    notes.push("Contact details were only partially detected.");
  }
  if (!sections.education?.length && !sections.experience?.length && !sections.projects?.length && !sections.skills?.length) {
    notes.push("The file may use an unusual layout; review the extracted text and add sections manually.");
  }

  return {
    rawText,
    fileName,
    fileType,
    engine: "local",
    notes,
    proposal: {
      personal: { ...contact, summary },
      experiences,
      education,
      certifications,
      skills,
      projects,
      languages,
      unclassified: [...new Set(unclassified)],
    },
  };
}

function contactsFound(email: string, phone: string): boolean {
  return Boolean(email && phone);
}

function sectionBlocks(lines: string[]): string[] {
  return lines
    .flatMap((line) => line.split(/\r?\n/))
    .map((line) => line.replace(BULLET_RE, "").trim())
    .filter((line) => line.length > 2);
}

/** Convert a reviewed draft into insertable profile entities (ids assigned). */
export function draftToEntities(draft: ImportedCvDraft) {
  const proposal = draft.proposal;
  return {
    experiences: proposal.experiences.map((item) => ({
      id: newId("exp"),
      company: item.company ?? "",
      jobTitle: item.jobTitle ?? "",
      employmentType: item.employmentType ?? "",
      location: item.location ?? "",
      startDate: item.startDate ?? "",
      endDate: item.endDate ?? "",
      isCurrent: item.isCurrent ?? false,
      responsibilities: item.responsibilities ?? [],
      achievements: item.achievements ?? [],
      technologies: item.technologies ?? [],
    })),
    education: proposal.education.map((item) => ({
      id: newId("edu"),
      institution: item.institution ?? "",
      qualification: item.qualification ?? "",
      fieldOfStudy: item.fieldOfStudy ?? "",
      kind: item.kind ?? "degree",
      location: item.location ?? "",
      startDate: item.startDate ?? "",
      endDate: item.endDate ?? "",
      description: item.description ?? "",
    })),
    certifications: proposal.certifications.map((item) => ({
      id: newId("cert"),
      name: item.name ?? "",
      issuer: item.issuer ?? "",
      issueDate: item.issueDate ?? "",
      credentialUrl: item.credentialUrl ?? "",
      description: item.description ?? "",
    })),
    skills: proposal.skills.map((item) => ({
      id: newId("skill"),
      name: item.name ?? "",
      category: item.category ?? "technical",
      proficiency: item.proficiency ?? "intermediate",
      years: item.years ?? null,
    })),
    projects: proposal.projects.map((item) => ({
      id: newId("proj"),
      name: item.name ?? "",
      description: item.description ?? "",
      role: item.role ?? "",
      technologies: item.technologies ?? [],
      achievements: item.achievements ?? [],
      projectUrl: item.projectUrl ?? "",
      repoUrl: item.repoUrl ?? "",
    })),
    languages: proposal.languages.map((item) => ({
      id: newId("lang"),
      name: item.name ?? "",
      proficiency: item.proficiency ?? "intermediate",
    })),
  };
}

/** Merge reviewed entities into a profile without silently dropping data. */
export function mergeEntities(
  profile: Profile,
  entities: ReturnType<typeof draftToEntities>,
  strategy: "merge" | "replace",
): Profile {
  if (strategy === "replace") {
    return {
      ...profile,
      experiences: entities.experiences,
      education: entities.education,
      certifications: entities.certifications,
      skills: entities.skills,
      projects: entities.projects,
      languages: entities.languages,
    };
  }
  const mergeByName = <T extends { id: string }>(existing: T[], incoming: T[], nameOf: (item: T) => string): T[] => {
    const result = [...existing];
    for (const item of incoming) {
      const key = normalize(nameOf(item));
      if (!key) continue;
      if (!result.some((current) => normalize(nameOf(current)) === key)) result.push(item);
    }
    return result;
  };
  return {
    ...profile,
    experiences: mergeByName(profile.experiences, entities.experiences, (item) => `${item.company} ${item.jobTitle}`),
    education: mergeByName(profile.education, entities.education, (item) => `${item.institution} ${item.qualification}`),
    certifications: mergeByName(profile.certifications, entities.certifications, (item) => item.name),
    skills: mergeByName(profile.skills, entities.skills, (item) => item.name),
    projects: mergeByName(profile.projects, entities.projects, (item) => item.name),
    languages: mergeByName(profile.languages, entities.languages, (item) => item.name),
  };
}

/** Merge only the personal fields the user explicitly selected. */
export function mergePersonal(
  profile: Profile,
  incoming: Partial<Profile["personal"]>,
  approvedKeys: Array<keyof Profile["personal"]>,
): Profile["personal"] {
  const next = { ...profile.personal };
  for (const key of approvedKeys) {
    const value = incoming[key];
    if (typeof value === "string" && value.trim()) next[key] = value.trim();
  }
  return next;
}
