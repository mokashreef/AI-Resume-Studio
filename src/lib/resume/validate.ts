import type { Profile } from "@/types/profile";
import type { ResumeDocument } from "@/types/resume";
import { knownSkillPhrases, containsPhrase, normalize } from "@/lib/local/text";

export type ValidationCode =
  | "metric"
  | "organization"
  | "degree"
  | "certification"
  | "skill"
  | "date"
  | "generic";

export interface ValidationWarning {
  id: string;
  code: ValidationCode;
  /** The suspicious token/phrase, shown in the warning message. */
  value: string;
  section: string;
  text: string;
}

export interface ValidationReport {
  ok: boolean;
  warnings: ValidationWarning[];
  checkedAt: string;
  sectionsChecked: number;
}

const COMMON_PROPER = new Set(
  `january february march april may june july august september october november december
  monday tuesday wednesday thursday friday saturday sunday
  english arabic french spanish german italian portuguese russian chinese japanese korean turkish
  linkedin github portfolio remote hybrid onsite
  يناير فبراير مارس أبريل ابريل مايو يونيو يوليو أغسطس اغسطس سبتمبر أكتوبر اكتوبر نوفمبر ديسمبر
  الإنجليزية العربية الفرنسية الألمانية الصينية اليابانية التركية`.split(/\s+/),
);

const DEGREE_CLAIM = /(bachelor|master'?s?|ph\.?d|doctorate|b\.?sc|m\.?sc|mba|university degree|بكالوريوس|ماجستير|دكتوراه|شهادة جامعية)/i;
const CERT_CLAIM = /((?:professional|officially|fully)\s+(?:certified|certification)|certified (?:in|as)|شهادة (?:معتمدة|مهنية)|حاصل على شهادة)/i;
const YEARS_CLAIM = /(\d{1,2})\s*\+?\s*(?:years?|yrs?|سنوات|سنة)/gi;

function numbersIn(text: string): string[] {
  return [...text.matchAll(/\d+(?:[.,]\d+)?%?/g)].map((match) => match[0]);
}

function normalizedNumberSet(values: string[]): Set<string> {
  return new Set(values.map((value) => value.replace(",", ".").replace("%", "")));
}

/** Proper-noun-ish tokens that a resume should only use if they are real. */
function properNouns(text: string): string[] {
  const results: string[] = [];
  const sentenceStarts = new Set<number>();
  let offset = 0;
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    sentenceStarts.add(offset);
    offset += sentence.length + 1;
  }
  const pattern = /(?<![\p{L}\d])([A-Z][\p{L}\d&'’.-]*(?:\s+[A-Z][\p{L}\d&'’.-]*)*)/gu;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at === 0 || sentenceStarts.has(at)) continue;
    // A match can cross a sentence boundary ("GCC. Experienced"). Keep only the
    // first sentence segment and drop trailing punctuation before checking it.
    const value = match[1]!
      .split(/(?<=[.!?])\s+/)[0]!
      .replace(/[.!?;:,]+$/g, "")
      .trim();
    if (value.length < 3) continue;
    results.push(value);
  }
  const technical = [...text.matchAll(/(?<![\p{L}\d])([A-Za-z][A-Za-z0-9.+#-]*[0-9+#][A-Za-z0-9.+#-]*)/gu)].map((m) => m[1]!);
  return [...new Set([...results, ...technical])];
}

export interface ValidateOptions {
  /** Additional legitimate vocabulary (job title, company, ATS keywords). */
  allowTerms?: string[];
  maxWarnings?: number;
}

export function validateResumeDocument(
  document: ResumeDocument,
  profile: Profile,
  options: ValidateOptions = {},
): ValidationReport {
  const warnings: ValidationWarning[] = [];
  const maxWarnings = options.maxWarnings ?? 24;
  const expires = (warning: ValidationWarning) => warnings.length < maxWarnings && warnings.push(warning);

  const profileText = [
    profile.personal.fullName,
    profile.personal.professionalTitle,
    profile.personal.summary,
    profile.personal.location,
    ...profile.experiences.flatMap((item) => [
      item.company,
      item.jobTitle,
      item.location,
      item.startDate,
      item.endDate,
      ...item.responsibilities,
      ...item.achievements,
      ...item.technologies,
    ]),
    ...profile.education.flatMap((item) => [item.institution, item.qualification, item.fieldOfStudy, item.description, item.startDate, item.endDate]),
    ...profile.skills.map((item) => item.name),
    ...profile.projects.flatMap((item) => [item.name, item.description, item.role, ...item.technologies, ...item.achievements]),
    ...profile.certifications.flatMap((item) => [item.name, item.issuer, item.issueDate, item.description]),
    ...profile.languages.map((item) => item.name),
  ]
    .filter(Boolean)
    .join("\n");

  const allowed = (options.allowTerms ?? []).filter(Boolean).join(" ");
  const sourceNumbers = normalizedNumberSet(numbersIn(profileText));
  const allowNumbers = normalizedNumberSet(numbersIn(allowed));
  const allowNouns = new Set(
    [...properNouns(allowed), ...(options.allowTerms ?? [])].flatMap((term) => normalize(term).split(" ")),
  );

  const addTextWarnings = (text: string, section: string) => {
    if (!text.trim()) return;

    for (const number of numbersIn(text)) {
      const normalized = number.replace(",", ".").replace("%", "");
      if (!sourceNumbers.has(normalized) && !allowNumbers.has(normalized) && Number(normalized) > 1) {
        expires({
          id: `${section}-metric-${number}`,
          code: "metric",
          value: number,
          section,
          text,
        });
      }
    }

    for (const noun of properNouns(text)) {
      const normalizedNoun = normalize(noun);
      if (COMMON_PROPER.has(normalizedNoun)) continue;
      if (containsPhrase(profileText, noun)) continue;
      const tokens = normalizedNoun.split(" ").filter((token) => token.length > 2);
      const allowedByJob = tokens.length > 0 && tokens.every((token) => allowNouns.has(token));
      if (allowedByJob) continue;
      if (tokens.length === 0) continue;
      const knownSkill = knownSkillPhrases.find((skill) => normalize(skill) === normalizedNoun);
      if (knownSkill && !containsPhrase(profileText, knownSkill)) {
        expires({ id: `${section}-skill-${noun}`, code: "skill", value: noun, section, text });
        continue;
      }
      expires({ id: `${section}-noun-${noun}`, code: "organization", value: noun, section, text });
    }

    if (DEGREE_CLAIM.test(text) && !DEGREE_CLAIM.test(profileText)) {
      expires({ id: `${section}-degree`, code: "degree", value: "", section, text });
    }
    if (CERT_CLAIM.test(text) && profile.certifications.length === 0) {
      expires({ id: `${section}-cert`, code: "certification", value: "", section, text });
    }
    for (const match of text.matchAll(YEARS_CLAIM)) {
      const years = Number(match[1]);
      if (years > 0 && !sourceNumbers.has(String(years))) {
        expires({ id: `${section}-years-${years}`, code: "metric", value: match[1]!, section, text });
      }
    }

    // Source bullets are the safest check: a rewritten bullet may change wording
    // but must keep the same core vocabulary. Flag entirely foreign sentences.
    if (document.meta.source === "ai" && text.split(/\s+/).length > 6) {
      const tokens = normalize(text).split(" ").filter((token) => token.length > 4);
      const sourceTokens = new Set(normalize(`${profileText} ${allowed}`).split(" "));
      const overlap = tokens.filter((token) => sourceTokens.has(token)).length;
      if (tokens.length >= 6 && overlap / tokens.length < 0.15) {
        expires({ id: `${section}-foreign-${warnings.length}`, code: "generic", value: "", section, text });
      }
    }
  };

  for (const section of document.sections) {
    if (!section.visible) continue;
    if (section.type === "summary") {
      addTextWarnings(section.text, section.title);
    } else if (section.type === "custom") {
      addTextWarnings(section.content, section.title);
    } else if (section.type === "experience") {
      for (const item of section.items) {
        const profileItem = profile.experiences.find(
          (entry) => normalize(entry.company) === normalize(item.company) && normalize(entry.jobTitle) === normalize(item.role),
        );
        if (!profileItem) {
          expires({
            id: `${section.id}-${item.id}-org`,
            code: "organization",
            value: [item.company, item.role].filter(Boolean).join(" — "),
            section: section.title,
            text: item.company,
          });
        } else {
          const dates = [profileItem.startDate, profileItem.isCurrent ? "" : profileItem.endDate].filter(Boolean);
          const docDates = [item.startDate, item.current ? "" : item.endDate].filter(Boolean);
          const mismatch = docDates.some((date) => date && !dates.includes(date));
          if (mismatch) {
            expires({
              id: `${section.id}-${item.id}-date`,
              code: "date",
              value: docDates.join(" – "),
              section: section.title,
              text: item.company,
            });
          }
        }
        for (const bullet of item.bullets) addTextWarnings(bullet, `${item.company} — ${item.role}`);
      }
    } else if (section.type === "projects") {
      for (const item of section.items) {
        if (!profile.projects.some((project) => normalize(project.name) === normalize(item.name))) {
          expires({
            id: `${section.id}-${item.id}-project`,
            code: "organization",
            value: item.name,
            section: section.title,
            text: item.description,
          });
        }
        addTextWarnings(item.description, `${section.title} — ${item.name}`);
        item.bullets.forEach((bullet) => addTextWarnings(bullet, `${section.title} — ${item.name}`));
      }
    } else if (section.type === "education") {
      for (const item of section.items) {
        const known = profile.education.some(
          (entry) => normalize(entry.institution) === normalize(item.institution),
        );
        if (item.institution && !known) {
          expires({
            id: `${section.id}-${item.id}-edu`,
            code: "organization",
            value: item.institution,
            section: section.title,
            text: item.institution,
          });
        }
      }
    } else if (section.type === "certifications") {
      for (const item of section.items) {
        if (!profile.certifications.some((entry) => normalize(entry.name) === normalize(item.name))) {
          expires({
            id: `${section.id}-${item.id}-cert`,
            code: "certification",
            value: item.name,
            section: section.title,
            text: item.name,
          });
        }
      }
    }
  }

  return {
    ok: warnings.length === 0,
    warnings,
    checkedAt: new Date().toISOString(),
    sectionsChecked: document.sections.filter((section) => section.visible).length,
  };
}

/** Validate free text (cover letters) with the same evidence rules. */
export function validateText(text: string, profile: Profile, options: ValidateOptions = {}): ValidationReport {
  const synthetic: ResumeDocument = {
    basics: { fullName: "", title: "", email: "", phone: "", location: "", links: [] },
    sections: [{ id: "letter", type: "custom", title: "Cover letter", visible: true, content: text }],
    meta: {
      language: "en",
      dir: "ltr",
      targetRole: "",
      company: "",
      generatedAt: new Date().toISOString(),
      source: "ai",
      profileId: profile.id,
    },
  };
  return validateResumeDocument(synthetic, profile, options);
}
