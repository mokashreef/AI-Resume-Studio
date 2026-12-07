import type { ID, Proficiency } from "./profile";

export type ResumeLanguage = "en" | "ar";

export type TemplateId =
  | "ats-minimal"
  | "modern-professional"
  | "classic-corporate"
  | "technical-developer"
  | "executive"
  | "creative-professional"
  | "academic";

export const TEMPLATE_IDS: TemplateId[] = [
  "ats-minimal",
  "modern-professional",
  "classic-corporate",
  "technical-developer",
  "executive",
  "creative-professional",
  "academic",
];

export type ResumeFontFamily = "sans" | "serif" | "mono";

export interface ResumeLink {
  label: string;
  url: string;
}

export interface ResumeBasics {
  fullName: string;
  title: string;
  email: string;
  phone: string;
  location: string;
  links: ResumeLink[];
}

export type SectionType =
  | "summary"
  | "experience"
  | "education"
  | "skills"
  | "projects"
  | "certifications"
  | "languages"
  | "custom";

export interface ResumeSectionBase {
  id: string;
  type: SectionType;
  title: string;
  visible: boolean;
}

export interface SummarySection extends ResumeSectionBase {
  type: "summary";
  text: string;
}

export interface ExperienceItem {
  id: string;
  company: string;
  role: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  bullets: string[];
  technologies: string[];
}

export interface ExperienceSection extends ResumeSectionBase {
  type: "experience";
  items: ExperienceItem[];
}

export interface EducationItem {
  id: string;
  institution: string;
  qualification: string;
  field: string;
  location: string;
  startDate: string;
  endDate: string;
  detail: string;
}

export interface EducationSection extends ResumeSectionBase {
  type: "education";
  items: EducationItem[];
}

export interface SkillGroup {
  id: string;
  label: string;
  items: string[];
}

export interface SkillsSection extends ResumeSectionBase {
  type: "skills";
  groups: SkillGroup[];
}

export interface ProjectItem {
  id: string;
  name: string;
  role: string;
  description: string;
  technologies: string[];
  bullets: string[];
  url: string;
  repoUrl: string;
}

export interface ProjectsSection extends ResumeSectionBase {
  type: "projects";
  items: ProjectItem[];
}

export interface CertificationItem {
  id: string;
  name: string;
  issuer: string;
  date: string;
  url: string;
}

export interface CertificationsSection extends ResumeSectionBase {
  type: "certifications";
  items: CertificationItem[];
}

export interface LanguageItem {
  id: string;
  name: string;
  level: string;
}

export interface LanguagesSection extends ResumeSectionBase {
  type: "languages";
  items: LanguageItem[];
}

export interface CustomSection extends ResumeSectionBase {
  type: "custom";
  content: string;
}

export type ResumeSection =
  | SummarySection
  | ExperienceSection
  | EducationSection
  | SkillsSection
  | ProjectsSection
  | CertificationsSection
  | LanguagesSection
  | CustomSection;

export type ResumeDocLanguage = ResumeLanguage;

export interface ResumeDocument {
  basics: ResumeBasics;
  sections: ResumeSection[];
  meta: {
    language: ResumeDocLanguage;
    dir: "ltr" | "rtl";
    targetRole: string;
    company: string;
    generatedAt: string;
    source: "ai" | "local" | "manual" | "import";
    profileId: ID | null;
    jobDescription?: string;
    customization?: string;
    /** Facts from the source profile used to validate claims. */
    verification?: ResumeVerification;
  };
}

/** Snapshot of the profile facts the document was built from (for validation). */
export interface ResumeVerification {
  verifiedAt: string;
  employers: string[];
  roles: string[];
  institutions: string[];
  certifications: string[];
  skills: string[];
  tools: string[];
  projects: string[];
  languages: string[];
  dates: string[];
  metrics: string[];
  /** Free-text statements supplied by the user that may be re-worded. */
  sourceBullets: string[];
}

export interface ResumeStyle {
  templateId: TemplateId;
  fontFamily: ResumeFontFamily;
  /** Body font size in points. */
  fontSize: number;
  lineHeight: number;
  /** Vertical gap between sections, in points. */
  sectionGap: number;
  /** Page margin in millimetres. */
  pageMargin: number;
  accentColor: string;
  textColor: string;
  headingStyle: "plain" | "underline" | "accent-bar" | "boxed";
  headingCase: "none" | "upper";
  showDivider: boolean;
  density: "compact" | "balanced" | "airy";
}

export interface Resume {
  id: ID;
  profileId: ID;
  applicationId: ID | null;
  title: string;
  targetRole: string;
  company: string;
  language: ResumeLanguage;
  templateId: TemplateId;
  style: ResumeStyle;
  document: ResumeDocument;
  createdAt: string;
  updatedAt: string;
}

export const defaultResumeStyle: ResumeStyle = {
  templateId: "ats-minimal",
  fontFamily: "sans",
  fontSize: 9.6,
  lineHeight: 1.4,
  sectionGap: 12,
  pageMargin: 15,
  accentColor: "#1d5c4a",
  textColor: "#1b1f1d",
  headingStyle: "underline",
  headingCase: "upper",
  showDivider: true,
  density: "balanced",
};

const proficiencyLabels: Record<Proficiency, { en: string; ar: string }> = {
  beginner: { en: "Beginner", ar: "مبتدئ" },
  intermediate: { en: "Intermediate", ar: "متوسط" },
  advanced: { en: "Advanced", ar: "متقدم" },
  expert: { en: "Expert", ar: "خبير" },
  native: { en: "Native", ar: "لغة أم" },
};

export function proficiencyLabel(level: Proficiency, language: ResumeLanguage): string {
  return proficiencyLabels[level][language];
}

export function sectionHeading(type: SectionType, language: ResumeLanguage): string {
  const headings: Record<SectionType, { en: string; ar: string }> = {
    summary: { en: "Professional Summary", ar: "الملخص المهني" },
    experience: { en: "Professional Experience", ar: "الخبرة المهنية" },
    education: { en: "Education", ar: "التعليم" },
    skills: { en: "Skills", ar: "المهارات" },
    projects: { en: "Selected Projects", ar: "مشاريع مختارة" },
    certifications: { en: "Certifications", ar: "الشهادات" },
    languages: { en: "Languages", ar: "اللغات" },
    custom: { en: "Additional Information", ar: "معلومات إضافية" },
  };
  return headings[type][language];
}
