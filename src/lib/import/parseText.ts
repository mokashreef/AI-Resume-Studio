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

const SECTION_PATTERNS: Array<{ key: string; pattern: RegExp }> = [
  { key: "summary", pattern: /^(professional\s+)?(summary|profile|objective|about me|الملخص|نبذة|الهدف الوظيفي)/i },
  { key: "experience", pattern: /^(work\s+|professional\s+|employment\s+)?(experience|history|employment|الخبرة|الخبرات|السيرة العملية)/i },
  { key: "education", pattern: /^(education|academic|qualifications|training|التعليم|المؤهلات|الدراسة|التدريب)/i },
  { key: "skills", pattern: /^(technical\s+)?(skills|competencies|expertise|المهارات|الكفاءات)/i },
  { key: "projects", pattern: /^(selected\s+)?(projects|portfolio|المشاريع|أعمال)/i },
  { key: "certifications", pattern: /^(certifications?|courses?|licenses?|certificates?|الشهادات|الدورات|الرخص)/i },
  { key: "languages", pattern: /^(languages|اللغات)/i },
];

const BULLET_RE = /^[\s•·*\-–—▪◦]\s*/;

function isHeading(line: string): string | null {
  if (line.length > 70) return null;
  const cleaned = line.replace(/[:：]+$/, "").trim();
  for (const { key, pattern } of SECTION_PATTERNS) {
    if (pattern.test(cleaned) && cleaned.split(/\s+/).length <= 6) return key;
  }
  return null;
}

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
  if (iso) return `${iso[1]}-${iso[2]!.padStart(2, "0")}`;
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
    /((?:[A-Za-z\u0600-\u06FF]+\s+)?(?:19|20)\d{2}|\d{1,2}\/(?:19|20)\d{2})\s*(?:[–—\-]|to|until|إلى|حتى)\s*((?:[A-Za-z\u0600-\u06FF]+\s+)?(?:19|20)\d{2}|present|current|now|الحالي|حتى الآن)/i.exec(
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

function parseExperienceBlock(block: string[]): Partial<Experience> | null {
  if (!block.length) return null;
  const header = block[0]!;
  const dateLine = block.slice(0, 3).find((line) => extractDateRange(line).start);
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
  const body = block.slice(bulletStart).filter((line) => line !== company && !extractDateRange(line).consumed);
  const bullets = body.map((line) => line.replace(/^[\s•·\-–—]+/, "").trim()).filter((line) => line.length > 3);
  const techLine = bullets.find((line) => /^(technologies|tools|stack|tech|الأدوات|التقنيات)\s*[:\-]/i.test(line));
  const technologies = techLine
    ? techLine.replace(/^(technologies|tools|stack|tech|الأدوات|التقنيات)\s*[:\-]\s*/i, "").split(/[,;|]/).map((t) => t.trim()).filter(Boolean)
    : [];
  return {
    company: company.replace(/[|–—]$/, "").trim(),
    jobTitle: title.trim(),
    location: "",
    startDate: dates?.start ?? "",
    endDate: dates?.end ?? "",
    isCurrent: dates?.current ?? false,
    responsibilities: bullets.filter((line) => line !== techLine),
    achievements: [],
    technologies,
  };
}

/**
 * Local CV parser. It is intentionally conservative: it only lifts text that is
 * present, and the import screen requires explicit approval of every item.
 */
export function parseCvLocally(rawText: string, fileName: string, fileType: ImportedCvDraft["fileType"]): ImportedCvDraft {
  const lines = rawText.split(/\r?\n/);
  const notes: string[] = [];
  const nonEmpty = lines.map((line) => line.trim()).filter(Boolean);

  const email = rawText.match(/[\w.+-]+@[\w-]+\.[\w.]{2,}/)?.[0] ?? "";
  const phone = rawText.match(/(?:\+?\d[\d\s().-]{7,}\d)/)?.[0]?.trim() ?? "";
  const linkedin = rawText.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/[\w/%-]+/i)?.[0]?.trim() ?? "";
  const github = rawText.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+/i)?.[0]?.trim() ?? "";
  const website = rawText.match(/https?:\/\/(?!.*(?:linkedin|github))[\w.-]+\.[a-z]{2,}[\w/.-]*/i)?.[0] ?? "";

  const nameCandidate = nonEmpty
    .slice(0, 4)
    .map((line) => line.replace(/^(cv|resume|curriculum vitae|السيرة الذاتية)\s*[:\-]?/i, "").trim())
    .find((line) => line.length > 2 && line.length < 60 && !line.includes("@") && !/\d{4}/.test(line) && !/https?:/i.test(line));
  const titleCandidate = nonEmpty
    .slice(0, 6)
    .find(
      (line, index) =>
        index > 0 &&
        line.length > 2 &&
        line.length < 80 &&
        line !== nameCandidate &&
        !line.includes("@") &&
        !/\d{3}/.test(line) &&
        !isHeading(line),
    );

  const sections: Record<string, string[]> = {};
  let current = "header";
  for (const raw of lines) {
    const line = raw.trim();
    const heading = line ? isHeading(line) : null;
    if (heading) {
      current = heading;
      sections[current] = sections[current] ?? [];
      continue;
    }
    if (!line) continue;
    sections[current] = sections[current] ?? [];
    sections[current]!.push(raw);
  }

  const experiences: Array<Partial<Experience>> = [];
  if (sections.experience?.length) {
    for (const block of splitBlocks(sections.experience)) {
      const parsed = parseExperienceBlock(block);
      if (parsed && (parsed.jobTitle || parsed.company)) experiences.push(parsed);
    }
  }
  if (!experiences.length) notes.push("No clearly formatted experience section was detected.");

  const education: Array<Partial<Education>> = [];
  if (sections.education?.length) {
    for (const block of splitBlocks(sections.education)) {
      const header = block[0] ?? "";
      const dates = extractDateRange(block.slice(0, 2).join(" "));
      const qualification = block.find((line) => /(bachelor|master|phd|diploma|degree|b\.?sc|m\.?sc|mba|بكالوريوس|ماجستير|دكتوراه|دبلوم)/i.test(line)) ?? "";
      const institution = block.find((line) => /(university|college|institute|school|academy|جامعة|كلية|معهد|مدرسة|أكاديمية)/i.test(line)) ?? header;
      education.push({
        institution: institution !== header ? institution : header,
        qualification,
        fieldOfStudy: "",
        kind: /phd|doctorate|دكتوراه/i.test(qualification) ? "degree" : /bachelor|master|mba|بكالوريوس|ماجستير|b\.?sc|m\.?sc/i.test(qualification) ? "degree" : /diploma|دبلوم/i.test(qualification) ? "vocational" : "other",
        startDate: dates.start,
        endDate: dates.end,
        description: "",
      });
    }
  }

  const certifications: Array<Partial<Certification>> = [];
  if (sections.certifications?.length) {
    sectionBlocks(sections.certifications).forEach((line) => {
      const dates = extractDateRange(line);
      certifications.push({
        name: line.replace(dates.consumed, "").replace(/[\s|,–—-]+$/, "").trim(),
        issuer: "",
        issueDate: dates.start,
        credentialUrl: "",
        description: "",
      });
    });
  }

  const skills: Array<Partial<Skill>> = [];
  if (sections.skills?.length) {
    const values = splitSkills(sections.skills.join(", "));
    for (const value of values.slice(0, 40)) {
      skills.push({ name: value, category: detectCategory(value), proficiency: "intermediate", years: null });
    }
  }

  const projects: Array<Partial<Project>> = [];
  if (sections.projects?.length) {
    for (const block of splitBlocks(sections.projects)) {
      const header = block[0] ?? "";
      const [namePart, ...rest] = header.split(/\s*[|–—]\s*/);
      projects.push({
        name: namePart?.trim() ?? "",
        role: rest.join(" — ").trim(),
        description: block.slice(1).join(" ").slice(0, 600),
        technologies: [],
        achievements: [],
        projectUrl: /https?:\/\/\S+/.exec(header)?.[0] ?? "",
        repoUrl: /https?:\/\/github\.com\/\S+/.exec(block.join(" "))?.[0] ?? "",
      });
    }
  }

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

  const summary = sections.summary?.join(" ").trim() ?? "";

  if (!contactsFound(email, phone)) {
    notes.push("Contact details were only partially detected.");
  }
  if (!sections.education?.length && !sections.experience?.length) {
    notes.push("The file may use an unusual layout; review the extracted text and add sections manually.");
  }

  return {
    rawText,
    fileName,
    fileType,
    engine: "local",
    notes,
    proposal: {
      personal: {
        fullName: nameCandidate ?? "",
        professionalTitle: titleCandidate ?? "",
        email,
        phone,
        location: "",
        linkedin,
        github,
        portfolio: website && !website.includes("linkedin") ? website : "",
        website: "",
        summary,
      },
      experiences,
      education,
      certifications,
      skills,
      projects,
      languages,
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
