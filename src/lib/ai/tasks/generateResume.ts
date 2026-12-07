import { z } from "zod";
import type { JobAnalysisResult } from "@/types/analysis";
import type { Profile } from "@/types/profile";
import type { ResumeDocument, ResumeLanguage, ResumeSection, ResumeStyle, SectionType, TemplateId } from "@/types/resume";
import { sectionHeading } from "@/types/resume";
import { completeForTask, isAIConfigured, taskSendsDataOffDevice } from "@/lib/ai/client";
import { parseWithSchema, flexibleString, stringArray } from "@/lib/ai/json";
import { buildResumePrompt } from "@/lib/ai/prompts";
import { settingsRepository } from "@/lib/db/repositories/settings";
import { analyzeLocally } from "@/lib/local/analyze";
import { buildResumeDocument, styleForTemplate } from "@/lib/resume/build";
import { validateResumeDocument, type ValidationReport } from "@/lib/resume/validate";
import { normalize } from "@/lib/local/text";

export interface GenerateResumeInput {
  profile: Profile;
  jobDescription: string;
  targetRole: string;
  company: string;
  language: ResumeLanguage;
  length: "one" | "two" | "auto";
  customization: string;
  templateId: TemplateId;
  providerId?: string;
  forceLocal?: boolean;
  analysis?: JobAnalysisResult | null;
}

export interface GeneratedResume {
  document: ResumeDocument;
  style: ResumeStyle;
  engine: "ai" | "local";
  notes: string[];
  validation: ValidationReport;
}

const schema = z.object({
  summary: flexibleString.optional(),
  experience: z
    .array(z.object({ id: flexibleString, bullets: stringArray }))
    .default([]),
  projects: z
    .array(z.object({ id: flexibleString, description: flexibleString.optional(), bullets: stringArray }))
    .default([]),
  skills: z
    .array(z.object({ label: flexibleString.optional(), items: stringArray }))
    .default([]),
  educationIds: stringArray,
  certificationIds: stringArray,
  languageIds: stringArray,
  sectionOrder: stringArray,
  notes: stringArray,
});

const SECTION_TYPES: SectionType[] = [
  "summary",
  "experience",
  "skills",
  "projects",
  "education",
  "certifications",
  "languages",
  "custom",
];

function knownSkillNames(profile: Profile): string[] {
  return [
    ...profile.skills.map((item) => item.name),
    ...profile.experiences.flatMap((item) => item.technologies),
    ...profile.projects.flatMap((item) => item.technologies),
  ].filter(Boolean);
}

function supportedSkill(value: string, known: string[]): boolean {
  return known.some((skill) => {
    const a = normalize(skill);
    const b = normalize(value);
    return a === b || (b.length > 2 && (a.includes(b) || b.includes(a)));
  });
}

/** Enforce one-page/two-page targets without truncating mid-token. */
function applyLength(document: ResumeDocument, length: GenerateResumeInput["length"]): void {
  const maxExperiences = length === "one" ? 3 : length === "two" ? 6 : 8;
  const maxBullets = length === "one" ? 4 : length === "two" ? 6 : 5;
  const maxProjects = length === "one" ? 2 : 4;
  for (const section of document.sections) {
    if (section.type === "experience") {
      section.items = section.items.slice(0, maxExperiences).map((item) => ({
        ...item,
        bullets: item.bullets.slice(0, maxBullets),
      }));
    }
    if (section.type === "projects") {
      section.items = section.items.slice(0, maxProjects);
    }
  }
}

function reorderSections(document: ResumeDocument, order: string[]): void {
  const requested = order.filter((value): value is SectionType => SECTION_TYPES.includes(value as SectionType));
  if (!requested.length) return;
  document.sections.sort((a, b) => {
    const ai = requested.indexOf(a.type);
    const bi = requested.indexOf(b.type);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
}

function findSection<T extends ResumeSection["type"]>(
  document: ResumeDocument,
  type: T,
): Extract<ResumeSection, { type: T }> | undefined {
  return document.sections.find((section) => section.type === type) as
    | Extract<ResumeSection, { type: T }>
    | undefined;
}

function applyAI(
  document: ResumeDocument,
  data: z.infer<typeof schema>,
  profile: Profile,
): { document: ResumeDocument; notes: string[] } {
  const notes: string[] = [];
  const summary = findSection(document, "summary");
  if (data.summary) {
    if (summary) {
      summary.text = data.summary;
    } else {
      document.sections.unshift({
        id: "sec_summary",
        type: "summary",
        title: sectionHeading("summary", document.meta.language),
        visible: true,
        text: data.summary,
      });
    }
  }

  const experience = findSection(document, "experience");
  if (experience) {
    const order = new Map(data.experience.map((item, index) => [item.id, index]));
    const rewritten = data.experience
      .map((item) => {
        const existing = experience.items.find((entry) => entry.id === item.id);
        if (!existing) return null;
        const bullets = item.bullets.map((bullet) => bullet.trim()).filter(Boolean).slice(0, 6);
        return bullets.length ? { ...existing, bullets } : existing;
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (rewritten.length) experience.items = rewritten;
    experience.items.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  }

  const projects = findSection(document, "projects");
  if (projects) {
    const known = new Set(projects.items.map((item) => item.id));
    const rewritten = data.projects
      .filter((item) => known.has(item.id))
      .map((item) => {
        const existing = projects.items.find((entry) => entry.id === item.id)!;
        return {
          ...existing,
          description: item.description || existing.description,
          bullets: item.bullets.length ? item.bullets : existing.bullets,
        };
      });
    if (rewritten.length) projects.items = rewritten;
  }

  const skills = findSection(document, "skills");
  if (skills && data.skills.length) {
    const known = knownSkillNames(profile);
    const groups = data.skills
      .map((group) => ({
        id: group.label ?? "",
        label: group.label ?? "",
        items: group.items.filter((item) => supportedSkill(item, known)),
      }))
      .filter((group) => group.items.length > 0);
    const dropped = data.skills.flatMap((group) => group.items).filter((item) => !supportedSkill(item, known));
    if (dropped.length) {
      notes.push(`Removed ${dropped.length} skill(s) not present in the profile: ${dropped.slice(0, 5).join(", ")}`);
    }
    if (groups.length) {
      skills.groups = groups.map((group, index) => ({
        id: `grp_${index}`,
        label: group.label || skills.title,
        items: group.items,
      }));
    } else {
      notes.push("AI skill groups did not match your profile, so your own skill groups were kept.");
    }
  }

  reorderSections(document, data.sectionOrder);
  return { document, notes };
}

export async function generateResume(input: GenerateResumeInput): Promise<GeneratedResume> {
  const analysis = input.analysis ?? null;
  const style = styleForTemplate(input.templateId);
  const baseOptions = {
    language: input.language,
    targetRole: input.targetRole,
    company: input.company,
    jobDescription: input.jobDescription,
    customization: input.customization,
    length: input.length,
    analysis: analysis?.analysis ?? null,
    match: analysis?.match ?? null,
  };

  let useAI = !input.forceLocal && (await isAIConfigured());
  if (useAI && (await taskSendsDataOffDevice("resume-generation", input.providerId))) {
    useAI = await settingsRepository
      .getAI()
      .then((settings) => settings.sendProfileDataConsent)
      .catch(() => false);
  }

  if (!useAI) {
    const localMatch = analysis ?? analyzeLocally(input.profile, input.jobDescription, input.language);
    const document = buildResumeDocument(input.profile, {
      ...baseOptions,
      analysis: localMatch.analysis,
      match: localMatch.match,
      source: "local",
    });
    return {
      document,
      style,
      engine: "local",
      notes: [],
      validation: validateResumeDocument(document, input.profile, { allowTerms: [input.targetRole, input.company] }),
    };
  }

  const prompt = buildResumePrompt({
    profile: input.profile,
    jobDescription: input.jobDescription,
    targetRole: input.targetRole,
    company: input.company,
    language: input.language,
    length: input.length,
    customization: input.customization,
    analysis: analysis?.analysis ?? null,
  });

  const response = await completeForTask(
    "resume-generation",
    {
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      temperature: 0.35,
      maxTokens: 4500,
      json: true,
    },
    { providerId: input.providerId },
  );

  let parsed: z.infer<typeof schema>;
  try {
    parsed = parseWithSchema(schema, response.text);
  } catch (error) {
    // A malformed first attempt is common with smaller models; retry once with a terse reminder.
    try {
      const retry = await completeForTask(
        "resume-generation",
        {
          messages: [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
            { role: "assistant", content: response.text.slice(0, 2000) },
            { role: "user", content: "That response was not valid JSON. Return ONLY the JSON object in the specified shape." },
          ],
          temperature: 0.2,
          maxTokens: 4500,
          json: true,
        },
        { providerId: input.providerId },
      );
      parsed = parseWithSchema(schema, retry.text);
    } catch {
      throw error;
    }
  }

  const baseline = buildResumeDocument(input.profile, {
    ...baseOptions,
    match: null,
    source: "ai",
  });
  const { document, notes } = applyAI(baseline, parsed, input.profile);
  applyLength(document, input.length);

  const validation = validateResumeDocument(document, input.profile, {
    allowTerms: [input.targetRole, input.company, ...input.profile.experiences.map((item) => item.company)],
  });

  return {
    document,
    style,
    engine: "ai",
    notes: [...notes, ...parsed.notes],
    validation,
  };
}

/** Rewrite only the summary for the editor, using the document's stored job context. */
export async function rewriteSummary(input: {
  profile: Profile;
  document: ResumeDocument;
  providerId?: string;
}): Promise<string> {
  const prompt = buildResumePrompt({
    profile: input.profile,
    jobDescription: input.document.meta.jobDescription ?? "",
    targetRole: input.document.meta.targetRole,
    company: input.document.meta.company,
    language: input.document.meta.language,
    length: "one",
    customization: "Rewrite only the professional summary. Keep it 2-4 sentences and strictly factual.",
  });
  const response = await completeForTask(
    "resume-generation",
    {
      messages: [
        { role: "system", content: prompt.system },
        {
          role: "user",
          content: `${prompt.user}\n\nReturn JSON: {"summary": "..."} with no other keys.`,
        },
      ],
      temperature: 0.35,
      maxTokens: 700,
      json: true,
    },
    { providerId: input.providerId },
  );
  const parsed = parseWithSchema(z.object({ summary: flexibleString }), response.text);
  if (!parsed.summary.trim()) throw new Error("Empty summary returned");
  return parsed.summary.trim();
}
