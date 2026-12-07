import { z } from "zod";
import type { Profile } from "@/types/profile";
import type { ResumeLanguage } from "@/types/resume";
import { completeForTask, isAIConfigured, taskSendsDataOffDevice } from "@/lib/ai/client";
import { parseWithSchema, flexibleString } from "@/lib/ai/json";
import { buildCoverLetterPrompt } from "@/lib/ai/prompts";
import { settingsRepository } from "@/lib/db/repositories/settings";
import { analyzeLocally } from "@/lib/local/analyze";
import { validateText, type ValidationReport } from "@/lib/resume/validate";

export interface GenerateLetterInput {
  profile: Profile;
  jobDescription: string;
  targetRole: string;
  company: string;
  language: ResumeLanguage;
  providerId?: string;
  forceLocal?: boolean;
  resumeId?: string | null;
  applicationId?: string | null;
}

export interface GeneratedLetter {
  content: string;
  engine: "ai" | "local";
  validation: ValidationReport;
}

/** Deterministic, factual letter assembled only from profile fields. */
export function localCoverLetter(input: {
  profile: Profile;
  jobDescription: string;
  targetRole: string;
  company: string;
  language: ResumeLanguage;
}): string {
  const { profile, language } = input;
  const ar = language === "ar";
  const match = analyzeLocally(profile, input.jobDescription, language).match;
  const relevantExperiences = match.relevantExperienceIds
    .map((id) => profile.experiences.find((item) => item.id === id))
    .filter((item): item is Profile["experiences"][number] => Boolean(item))
    .slice(0, 2);
  const relevantSkills = match.relevantSkills.slice(0, 5);
  const role = input.targetRole || profile.personal.professionalTitle;
  const company = input.company;
  const greeting = ar ? "إلى فريق التوظيف المحترم،" : "Dear Hiring Manager,";
  const signOff = ar ? "مع التقدير،" : "Sincerely,";
  const name = profile.personal.fullName || "";

  if (ar) {
    const paragraphs: string[] = [];
    paragraphs.push(
      `أتقدّم بطلب للتقدم لوظيفة ${role}${company ? ` في ${company}` : ""}. يوضح ملفي المهني خبرة عملية مباشرة ذات صلة بهذا الدور.`,
    );
    if (relevantExperiences.length) {
      const experience = relevantExperiences[0]!;
      const bullets = [...experience.achievements, ...experience.responsibilities].slice(0, 2);
      paragraphs.push(
        [
          experience.jobTitle && experience.company
            ? `عملت مؤخرًا بصفة ${experience.jobTitle} في ${experience.company}.`
            : "",
          ...bullets.map((bullet) => `${bullet.replace(/[.،]$/, "")}.`),
        ]
          .filter(Boolean)
          .join(" "),
      );
    }
    if (relevantSkills.length) {
      paragraphs.push(`تشمل مهاراتي ذات الصلة: ${relevantSkills.join("، ")}.`);
    }
    paragraphs.push(
      `سأرحّب بفرصة لمناقشة كيف يمكنني المساهمة في ${company || "فريقكم"}. شكرًا لوقتكم واهتمامكم.`,
    );
    return [greeting, "", ...paragraphs.map((p) => `${p}\n`), signOff, name].join("\n").trim();
  }

  const paragraphs: string[] = [];
  paragraphs.push(
    `I am writing to apply for the ${role} role${company ? ` at ${company}` : ""}. My background combines hands-on delivery with a focus on measurable, practical outcomes.`,
  );
  if (relevantExperiences.length) {
    const experience = relevantExperiences[0]!;
    const bullets = [...experience.achievements, ...experience.responsibilities].slice(0, 2);
    paragraphs.push(
      [
        experience.jobTitle && experience.company
          ? `Most recently, I worked as ${experience.jobTitle} at ${experience.company}.`
          : "",
        ...bullets.map((bullet) => `${bullet.replace(/[.。]$/, "")}.`),
      ]
        .filter(Boolean)
        .join(" "),
    );
  }
  if (relevantSkills.length) {
    paragraphs.push(`The requirements you listed align with my experience in ${relevantSkills.join(", ")}.`);
  }
  paragraphs.push(
    `I would welcome the chance to discuss how I can contribute to ${company || "your team"}. Thank you for your time and consideration.`,
  );
  return [greeting, "", ...paragraphs.map((p) => `${p}\n`), signOff, name].join("\n").trim();
}

const schema = z.object({ content: flexibleString });

export async function generateCoverLetter(input: GenerateLetterInput): Promise<GeneratedLetter> {
  const allowTerms = [input.targetRole, input.company];
  const local = (): GeneratedLetter => {
    const content = localCoverLetter(input);
    return { content, engine: "local", validation: validateText(content, input.profile, { allowTerms }) };
  };

  if (input.forceLocal) return local();

  const configured = await isAIConfigured();
  if (!configured) return local();
  if (await taskSendsDataOffDevice("cover-letter", input.providerId)) {
    const settings = await settingsRepository.getAI();
    if (!settings.sendProfileDataConsent) return local();
  }

  const prompt = buildCoverLetterPrompt({
    profile: input.profile,
    jobDescription: input.jobDescription,
    targetRole: input.targetRole,
    company: input.company,
    language: input.language,
  });
  const response = await completeForTask(
    "cover-letter",
    {
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      temperature: 0.5,
      maxTokens: 1500,
      json: true,
    },
    { providerId: input.providerId },
  );
  const parsed = parseWithSchema(schema, response.text);
  const content = parsed.content.trim();
  if (!content) throw new Error("The provider returned an empty letter.");
  return {
    content,
    engine: "ai",
    validation: validateText(content, input.profile, { allowTerms }),
  };
}
