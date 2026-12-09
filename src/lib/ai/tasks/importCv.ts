import { z } from "zod";
import type { ImportedCvDraft } from "@/types/analysis";
import { completeForTask, isAIConfigured } from "@/lib/ai/client";
import { parseWithSchema, flexibleString, stringArray } from "@/lib/ai/json";
import { buildImportPrompt } from "@/lib/ai/prompts";
import { newId } from "@/lib/db/helpers";
import { parseCvLocally } from "@/lib/import/parseText";
import { looksLikeCertification } from "@/lib/import/sections";

const schema = z.object({
  personal: z
    .object({
      fullName: flexibleString.optional(),
      professionalTitle: flexibleString.optional(),
      email: flexibleString.optional(),
      phone: flexibleString.optional(),
      location: flexibleString.optional(),
      linkedin: flexibleString.optional(),
      github: flexibleString.optional(),
      portfolio: flexibleString.optional(),
      website: flexibleString.optional(),
      summary: flexibleString.optional(),
    })
    .default({}),
  experiences: z
    .array(
      z.object({
        company: flexibleString.optional(),
        jobTitle: flexibleString.optional(),
        employmentType: flexibleString.optional(),
        location: flexibleString.optional(),
        startDate: flexibleString.optional(),
        endDate: flexibleString.optional(),
        responsibilities: stringArray,
        achievements: stringArray,
        technologies: stringArray,
      }),
    )
    .default([]),
  education: z
    .array(
      z.object({
        institution: flexibleString.optional(),
        qualification: flexibleString.optional(),
        fieldOfStudy: flexibleString.optional(),
        kind: flexibleString.optional(),
        location: flexibleString.optional(),
        startDate: flexibleString.optional(),
        endDate: flexibleString.optional(),
        description: flexibleString.optional(),
      }),
    )
    .default([]),
  certifications: z
    .array(
      z.object({
        name: flexibleString.optional(),
        issuer: flexibleString.optional(),
        issueDate: flexibleString.optional(),
        credentialUrl: flexibleString.optional(),
        description: flexibleString.optional(),
      }),
    )
    .default([]),
  skills: z
    .array(
      z.object({
        name: flexibleString.optional(),
        category: flexibleString.optional(),
        proficiency: flexibleString.optional(),
        years: z.union([z.number(), z.string(), z.null()]).optional(),
      }),
    )
    .default([]),
  projects: z
    .array(
      z.object({
        name: flexibleString.optional(),
        description: flexibleString.optional(),
        role: flexibleString.optional(),
        technologies: stringArray,
        achievements: stringArray,
        projectUrl: flexibleString.optional(),
        repoUrl: flexibleString.optional(),
      }),
    )
    .default([]),
  languages: z
    .array(
      z.object({
        name: flexibleString.optional(),
        proficiency: flexibleString.optional(),
      }),
    )
    .default([]),
  unclassified: stringArray,
  notes: stringArray,
});

const SKILL_CATEGORIES = ["technical", "soft", "tool", "domain", "language"] as const;
const PROFICIENCIES = ["beginner", "intermediate", "advanced", "expert", "native"] as const;

function pick<T extends string>(options: readonly T[], value: string | undefined, fallback: T): T {
  const normalized = (value ?? "").toLowerCase();
  return options.find((option) => option === normalized) ?? fallback;
}

/** Normalize model-produced dates to YYYY-MM without inventing precision. */
function normalizeDate(value: string | undefined): string {
  if (!value) return "";
  const iso = /^(\d{4})-(\d{1,2})/.exec(value.trim());
  if (iso) return `${iso[1]}-${iso[2]!.padStart(2, "0")}`;
  const yearOnly = /^(\d{4})$/.exec(value.trim());
  if (yearOnly) return `${yearOnly[1]}-01`;
  return "";
}

export async function parseCvWithAI(
  extracted: { text: string; fileName: string; fileType: ImportedCvDraft["fileType"] },
  providerId?: string,
): Promise<ImportedCvDraft> {
  const prompt = buildImportPrompt(extracted.text.slice(0, 28_000));
  const response = await completeForTask(
    "cv-extraction",
    {
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      temperature: 0.1,
      maxTokens: 5000,
      json: true,
    },
    { providerId, requireConsent: true },
  );
  const data = parseWithSchema(schema, response.text);

  const proposal: ImportedCvDraft["proposal"] = {
    personal: {
      fullName: data.personal.fullName ?? "",
      professionalTitle: data.personal.professionalTitle ?? "",
      email: data.personal.email ?? "",
      phone: data.personal.phone ?? "",
      location: data.personal.location ?? "",
      linkedin: data.personal.linkedin ?? "",
      github: data.personal.github ?? "",
      portfolio: data.personal.portfolio ?? "",
      website: data.personal.website ?? "",
      summary: data.personal.summary ?? "",
    },
    experiences: data.experiences.map((item) => ({
      id: newId("exp"),
      company: item.company ?? "",
      jobTitle: item.jobTitle ?? "",
      employmentType: item.employmentType ?? "",
      location: item.location ?? "",
      startDate: normalizeDate(item.startDate),
      endDate: normalizeDate(item.endDate),
      isCurrent: /present|current|now|الحالي|حتى الآن/i.test(item.endDate ?? ""),
      responsibilities: item.responsibilities.slice(0, 12),
      achievements: item.achievements.slice(0, 12),
      technologies: item.technologies.slice(0, 24),
    })),
    education: data.education.map((item) => ({
      id: newId("edu"),
      institution: item.institution ?? "",
      qualification: item.qualification ?? "",
      fieldOfStudy: item.fieldOfStudy ?? "",
      kind: pick(["degree", "secondary", "vocational", "certificate", "course", "other"] as const, item.kind, "degree"),
      location: item.location ?? "",
      startDate: normalizeDate(item.startDate),
      endDate: normalizeDate(item.endDate),
      description: item.description ?? "",
    })),
    certifications: data.certifications
      // Never let a prompt, placeholder or missing-information reminder through
      // as a credential, even if the model mislabeled it.
      .filter((item) => item.name && looksLikeCertification(item.name))
      .map((item) => ({
        id: newId("cert"),
        name: item.name ?? "",
        issuer: item.issuer ?? "",
        issueDate: normalizeDate(item.issueDate),
        credentialUrl: item.credentialUrl ?? "",
        description: item.description ?? "",
      })),
    skills: data.skills
      .filter((item) => (item.name ?? "").length > 0)
      .map((item) => ({
        id: newId("skill"),
        name: item.name ?? "",
        category: pick(SKILL_CATEGORIES, item.category, "technical"),
        proficiency: pick(PROFICIENCIES, item.proficiency, "intermediate"),
        years: item.years == null || item.years === "" ? null : Number(item.years) || null,
      })),
    projects: data.projects.map((item) => ({
      id: newId("proj"),
      name: item.name ?? "",
      description: item.description ?? "",
      role: item.role ?? "",
      technologies: item.technologies,
      achievements: item.achievements,
      projectUrl: item.projectUrl ?? "",
      repoUrl: item.repoUrl ?? "",
    })),
    languages: data.languages
      .filter((item) => (item.name ?? "").length > 0)
      .map((item) => ({
        id: newId("lang"),
        name: item.name ?? "",
        proficiency: pick(PROFICIENCIES, item.proficiency, "intermediate"),
      })),
    unclassified: data.unclassified,
  };

  return {
    rawText: extracted.text,
    fileName: extracted.fileName,
    fileType: extracted.fileType,
    engine: "ai",
    notes: data.notes,
    proposal,
  };
}

export async function structureCv(
  extracted: { text: string; fileName: string; fileType: ImportedCvDraft["fileType"] },
  providerId?: string,
): Promise<ImportedCvDraft> {
  if (await isAIConfigured()) {
    return parseCvWithAI(extracted, providerId);
  }
  return parseCvLocally(extracted.text, extracted.fileName, extracted.fileType);
}
