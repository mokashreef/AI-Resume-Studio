import type { Profile, SkillCategory } from "@/types/profile";
import type {
  EducationItem,
  ExperienceItem,
  ResumeBasics,
  ResumeDocument,
  ResumeLanguage,
  ResumeLink,
  ResumeSection,
  ResumeStyle,
  ResumeVerification,
  SectionType,
  TemplateId,
} from "@/types/resume";
import { defaultResumeStyle, proficiencyLabel, sectionHeading } from "@/types/resume";
import { translate } from "@/lib/i18n";
import type { JobAnalysis, MatchAnalysis } from "@/types/analysis";
import { newId } from "@/lib/db/helpers";
import { containsPhrase } from "@/lib/local/text";

export interface TemplateMeta {
  id: TemplateId;
  layout: "single" | "two-column";
  atsSafe: boolean;
  defaultStyle: Partial<ResumeStyle>;
}

export const TEMPLATES: TemplateMeta[] = [
  {
    id: "ats-minimal",
    layout: "single",
    atsSafe: true,
    defaultStyle: { fontFamily: "sans", headingStyle: "underline", accentColor: "#1c1f1d", headingCase: "upper", fontSize: 9.6 },
  },
  {
    id: "modern-professional",
    layout: "two-column",
    atsSafe: true,
    defaultStyle: { fontFamily: "sans", headingStyle: "accent-bar", accentColor: "#1d5c4a", headingCase: "upper", fontSize: 9.4 },
  },
  {
    id: "classic-corporate",
    layout: "single",
    atsSafe: true,
    defaultStyle: { fontFamily: "serif", headingStyle: "underline", accentColor: "#27303a", headingCase: "upper", fontSize: 9.8 },
  },
  {
    id: "technical-developer",
    layout: "single",
    atsSafe: true,
    defaultStyle: { fontFamily: "mono", headingStyle: "accent-bar", accentColor: "#0f5f57", headingCase: "upper", fontSize: 9.0, density: "compact" },
  },
  {
    id: "executive",
    layout: "single",
    atsSafe: true,
    defaultStyle: { fontFamily: "serif", headingStyle: "plain", accentColor: "#6b4a2f", headingCase: "none", fontSize: 10 },
  },
  {
    id: "creative-professional",
    layout: "two-column",
    atsSafe: false,
    defaultStyle: { fontFamily: "sans", headingStyle: "accent-bar", accentColor: "#a86232", headingCase: "none", fontSize: 9.4, pageMargin: 14 },
  },
  {
    id: "academic",
    layout: "single",
    atsSafe: true,
    defaultStyle: { fontFamily: "serif", headingStyle: "underline", accentColor: "#22262b", headingCase: "upper", fontSize: 9.6, density: "compact" },
  },
];

export const templateMeta = (id: TemplateId): TemplateMeta => TEMPLATES.find((item) => item.id === id) ?? TEMPLATES[0]!;

export const styleForTemplate = (id: TemplateId, overrides: Partial<ResumeStyle> = {}): ResumeStyle => ({
  ...defaultResumeStyle,
  ...templateMeta(id).defaultStyle,
  ...overrides,
  templateId: id,
});

const DEFAULT_ORDER: SectionType[] = [
  "summary",
  "experience",
  "skills",
  "projects",
  "education",
  "certifications",
  "languages",
];

export const emptySection = (type: SectionType, language: ResumeLanguage): ResumeSection => {
  const base = { id: newId("sec"), title: sectionHeading(type, language), visible: true };
  switch (type) {
    case "summary":
      return { ...base, type, text: "" };
    case "experience":
      return { ...base, type, items: [] };
    case "education":
      return { ...base, type, items: [] };
    case "skills":
      return { ...base, type, groups: [] };
    case "projects":
      return { ...base, type, items: [] };
    case "certifications":
      return { ...base, type, items: [] };
    case "languages":
      return { ...base, type, items: [] };
    case "custom":
      return { ...base, type, content: "" };
  }
};

export function normalizeUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function buildBasics(profile: Profile): ResumeBasics {
  const p = profile.personal;
  const links: ResumeLink[] = [
    { label: "LinkedIn", url: normalizeUrl(p.linkedin) },
    { label: "GitHub", url: normalizeUrl(p.github) },
    { label: "Portfolio", url: normalizeUrl(p.portfolio) },
    { label: "Website", url: normalizeUrl(p.website) },
  ].filter((link) => link.url);
  return {
    fullName: p.fullName,
    title: p.professionalTitle,
    email: p.email,
    phone: p.phone,
    location: p.location,
    links,
  };
}

export function verificationSnapshot(profile: Profile): ResumeVerification {
  const p = profile.personal;
  const textBlobs = [
    p.summary,
    ...profile.experiences.flatMap((item) => [...item.responsibilities, ...item.achievements]),
    ...profile.projects.flatMap((item) => [item.description, ...item.achievements]),
    ...profile.education.map((item) => item.description),
    ...profile.certifications.map((item) => item.description),
  ].filter(Boolean);

  const metrics = new Set<string>();
  for (const blob of textBlobs) {
    for (const match of blob.matchAll(/\d+(?:[.,]\d+)?%?/g)) metrics.add(match[0]);
  }

  return {
    verifiedAt: new Date().toISOString(),
    employers: profile.experiences.map((item) => item.company).filter(Boolean),
    roles: profile.experiences.map((item) => item.jobTitle).filter(Boolean),
    institutions: profile.education.map((item) => item.institution).filter(Boolean),
    certifications: profile.certifications.map((item) => item.name).filter(Boolean),
    skills: profile.skills.map((item) => item.name).filter(Boolean),
    tools: [...new Set([...profile.skills.flatMap((s) => (s.category === "tool" ? [s.name] : [])), ...profile.experiences.flatMap((e) => e.technologies), ...profile.projects.flatMap((pr) => pr.technologies)])],
    projects: profile.projects.map((item) => item.name).filter(Boolean),
    languages: profile.languages.map((item) => item.name).filter(Boolean),
    dates: [...profile.experiences.flatMap((item) => [item.startDate, item.endDate]), ...profile.education.flatMap((item) => [item.startDate, item.endDate])].filter(Boolean),
    metrics: [...metrics],
    sourceBullets: textBlobs,
  };
}

export interface GenerateOptions {
  language: ResumeLanguage;
  targetRole: string;
  company: string;
  jobDescription: string;
  customization: string;
  length: "one" | "two" | "auto";
  templateId?: TemplateId;
  analysis?: JobAnalysis | null;
  match?: MatchAnalysis | null;
  source: ResumeDocument["meta"]["source"];
}

const groupLabelKey: Record<Exclude<SkillCategory, "language">, Parameters<typeof translate>[1]> = {
  technical: "category.technical",
  soft: "category.soft",
  tool: "category.tool",
  domain: "category.domain",
};

export function groupSkills(profile: Profile, language: ResumeLanguage): Array<{ id: string; label: string; items: string[] }> {
  const categories: Exclude<SkillCategory, "language">[] = ["technical", "tool", "domain", "soft"];
  return categories
    .map((category) => ({
      id: newId("grp"),
      label: translate(language, groupLabelKey[category]),
      items: profile.skills.filter((skill) => skill.category === category).map((skill) => skill.name),
    }))
    .filter((group) => group.items.length > 0);
}

function limitFor(length: GenerateOptions["length"]) {
  if (length === "one") return { experiences: 3, bullets: 3, projects: 2, projectsBullets: 1 };
  if (length === "two") return { experiences: 6, bullets: 5, projects: 4, projectsBullets: 2 };
  return { experiences: 8, bullets: 4, projects: 3, projectsBullets: 2 };
}

function bestBullets(profile: Profile, experienceId: string, keywordTerms: string[], limit: number): string[] {
  const experience = profile.experiences.find((item) => item.id === experienceId);
  if (!experience) return [];
  const all = [...experience.achievements, ...experience.responsibilities].filter(Boolean);
  return all
    .map((bullet, index) => ({
      bullet,
      index,
      score: keywordTerms.filter((term) => containsPhrase(bullet, term)).length + (bullet.length > 60 ? 0.2 : 0),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.bullet);
}

function experienceItem(profile: Profile, experienceId: string, bullets: string[]): ExperienceItem | null {
  const item = profile.experiences.find((experience) => experience.id === experienceId);
  if (!item) return null;
  return {
    id: item.id,
    company: item.company,
    role: item.jobTitle,
    location: item.location,
    startDate: item.startDate,
    endDate: item.isCurrent ? "" : item.endDate,
    current: item.isCurrent,
    bullets,
    technologies: item.technologies,
  };
}

/**
 * Deterministic, truthful document assembly. Used by the offline engine and as
 * the structural skeleton that AI rewrites are merged into. Organizations,
 * dates, institutions and credentials always come from the profile.
 */
export function buildResumeDocument(profile: Profile, options: GenerateOptions): ResumeDocument {
  const language = options.language;
  const limits = limitFor(options.length);
  const keywordTerms = [...(options.analysis?.requiredSkills ?? []), ...(options.analysis?.keywords ?? [])];
  const experienceIds = (
    options.match?.relevantExperienceIds.length
      ? options.match.relevantExperienceIds
      : profile.experiences.map((item) => item.id)
  ).slice(0, limits.experiences);

  const experiences = experienceIds
    .map((id) => experienceItem(profile, id, bestBullets(profile, id, keywordTerms, limits.bullets)))
    .filter((item): item is ExperienceItem => Boolean(item));

  const projectIds = options.match?.relevantProjectIds.length
    ? options.match.relevantProjectIds
    : profile.projects.map((item) => item.id);

  const projects = projectIds
    .slice(0, limits.projects)
    .map((id) => profile.projects.find((item) => item.id === id))
    .filter((item): item is Profile["projects"][number] => Boolean(item))
    .map((item) => ({
      id: item.id,
      name: item.name,
      role: item.role,
      description: item.description,
      technologies: item.technologies,
      bullets: [...item.achievements].slice(0, limits.projectsBullets),
      url: normalizeUrl(item.projectUrl),
      repoUrl: normalizeUrl(item.repoUrl),
    }));

  const education: EducationItem[] = profile.education.map((item) => ({
    id: item.id,
    institution: item.institution,
    qualification: item.qualification,
    field: item.fieldOfStudy,
    location: item.location,
    startDate: item.startDate,
    endDate: item.endDate,
    detail: item.description,
  }));

  const sections: ResumeSection[] = [];
  const order = DEFAULT_ORDER;

  for (const type of order) {
    const base = { id: newId("sec"), title: sectionHeading(type, language), visible: true };
    if (type === "summary") {
      const summary = buildLocalSummary(profile, language);
      if (summary) sections.push({ ...base, type, text: summary });
    } else if (type === "experience" && experiences.length) {
      sections.push({ ...base, type, items: experiences });
    } else if (type === "skills" && profile.skills.length) {
      sections.push({ ...base, type, groups: groupSkills(profile, language) });
    } else if (type === "projects" && projects.length) {
      sections.push({ ...base, type, items: projects });
    } else if (type === "education" && education.length) {
      sections.push({ ...base, type, items: education });
    } else if (type === "certifications" && profile.certifications.length) {
      sections.push({
        ...base,
        type,
        items: profile.certifications.map((item) => ({
          id: item.id,
          name: item.name,
          issuer: item.issuer,
          date: item.issueDate,
          url: normalizeUrl(item.credentialUrl),
        })),
      });
    } else if (type === "languages" && profile.languages.length) {
      sections.push({
        ...base,
        type,
        items: profile.languages.map((item) => ({
          id: item.id,
          name: item.name,
          level: proficiencyLabel(item.proficiency, language),
        })),
      });
    }
  }

  return {
    basics: buildBasics(profile),
    sections,
    meta: {
      language,
      dir: language === "ar" ? "rtl" : "ltr",
      targetRole: options.targetRole,
      company: options.company,
      generatedAt: new Date().toISOString(),
      source: options.source,
      profileId: profile.id,
      jobDescription: options.jobDescription,
      customization: options.customization,
      verification: verificationSnapshot(profile),
    },
  };
}

/** Factual summary assembled from profile fields when the user has none. */
export function buildLocalSummary(profile: Profile, language: ResumeLanguage): string {
  if (profile.personal.summary.trim()) return profile.personal.summary.trim();
  const title = profile.personal.professionalTitle.trim();
  const companies = [...new Set(profile.experiences.map((item) => item.company).filter(Boolean))].slice(0, 2);
  const skills = profile.skills.filter((s) => s.category !== "soft").map((s) => s.name).slice(0, 5);
  if (language === "ar") {
    const parts = [title].filter(Boolean);
    if (companies.length) parts.push(`خبرة عملية في ${companies.join(" و")}`);
    if (skills.length) parts.push(`أبرز المهارات: ${skills.join("، ")}`);
    return parts.length ? `${parts.join(". ")}.` : "";
  }
  const parts = [title].filter(Boolean);
  if (companies.length) parts.push(`Hands-on experience at ${companies.join(" and ")}`);
  if (skills.length) parts.push(`Core skills: ${skills.join(", ")}`);
  return parts.length ? `${parts.join(". ")}.` : "";
}
