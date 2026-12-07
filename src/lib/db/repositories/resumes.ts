import type { Resume, ResumeDocument, ResumeLanguage, ResumeStyle, TemplateId } from "@/types/resume";
import { defaultResumeStyle } from "@/types/resume";
import { getDatabase, queryOne } from "../client";
import { asString, newId, nowIso, parseJson } from "../helpers";

export interface ResumeSummary {
  id: string;
  title: string;
  targetRole: string;
  company: string;
  language: ResumeLanguage;
  templateId: TemplateId;
  createdAt: string;
  updatedAt: string;
}

function mapResume(row: Record<string, unknown>): Resume {
  return {
    id: asString(row.id),
    profileId: asString(row.profile_id),
    applicationId: row.application_id ? asString(row.application_id) : null,
    title: asString(row.title),
    targetRole: asString(row.target_role),
    company: asString(row.company),
    language: (asString(row.language) || "en") as ResumeLanguage,
    templateId: (asString(row.template_id) || "ats-minimal") as TemplateId,
    style: { ...defaultResumeStyle, ...parseJson<Partial<ResumeStyle>>(row.style, {}) },
    document: parseJson<ResumeDocument>(row.document, {
      basics: { fullName: "", title: "", email: "", phone: "", location: "", links: [] },
      sections: [],
      meta: {
        language: "en",
        dir: "ltr",
        targetRole: "",
        company: "",
        generatedAt: nowIso(),
        source: "manual",
        profileId: null,
      },
    }),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

export class ResumeRepository {
  async list(): Promise<ResumeSummary[]> {
    const db = await getDatabase();
    const rows = await db.select(
      `SELECT id, title, target_role, company, language, template_id, created_at, updated_at
       FROM resumes ORDER BY updated_at DESC`,
    );
    return rows.map((row) => ({
      id: asString(row.id),
      title: asString(row.title),
      targetRole: asString(row.target_role),
      company: asString(row.company),
      language: (asString(row.language) || "en") as ResumeLanguage,
      templateId: (asString(row.template_id) || "ats-minimal") as TemplateId,
      createdAt: asString(row.created_at),
      updatedAt: asString(row.updated_at),
    }));
  }

  async get(id: string): Promise<Resume | null> {
    const row = await queryOne("SELECT * FROM resumes WHERE id = ?", [id]);
    return row ? mapResume(row) : null;
  }

  async create(input: {
    profileId: string;
    title: string;
    targetRole: string;
    company: string;
    language: ResumeLanguage;
    document: ResumeDocument;
    style: ResumeStyle;
    applicationId?: string | null;
  }): Promise<Resume> {
    const db = await getDatabase();
    const resume: Resume = {
      id: newId("res"),
      profileId: input.profileId,
      applicationId: input.applicationId ?? null,
      title: input.title,
      targetRole: input.targetRole,
      company: input.company,
      language: input.language,
      templateId: input.style.templateId,
      style: input.style,
      document: input.document,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    await db.execute(
      `INSERT INTO resumes (id, profile_id, application_id, title, target_role, company, language, template_id,
        style, document, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        resume.id,
        resume.profileId,
        resume.applicationId,
        resume.title,
        resume.targetRole,
        resume.company,
        resume.language,
        resume.templateId,
        JSON.stringify(resume.style),
        JSON.stringify(resume.document),
        resume.createdAt,
        resume.updatedAt,
      ],
    );
    return resume;
  }

  async save(resume: Resume): Promise<Resume> {
    const db = await getDatabase();
    const updatedAt = nowIso();
    await db.execute(
      `UPDATE resumes SET title = ?, target_role = ?, company = ?, language = ?, template_id = ?, style = ?,
        document = ?, application_id = ?, updated_at = ? WHERE id = ?`,
      [
        resume.title,
        resume.targetRole,
        resume.company,
        resume.language,
        resume.style.templateId,
        JSON.stringify(resume.style),
        JSON.stringify(resume.document),
        resume.applicationId,
        updatedAt,
        resume.id,
      ],
    );
    return { ...resume, updatedAt };
  }

  async updateDocument(id: string, document: ResumeDocument): Promise<void> {
    const db = await getDatabase();
    await db.execute("UPDATE resumes SET document = ?, updated_at = ? WHERE id = ?", [
      JSON.stringify(document),
      nowIso(),
      id,
    ]);
  }

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    await db.execute("DELETE FROM resumes WHERE id = ?", [id]);
  }

  async count(): Promise<number> {
    const row = await queryOne<{ count: number }>("SELECT COUNT(*) AS count FROM resumes");
    return Number(row?.count ?? 0);
  }
}

export const resumeRepository = new ResumeRepository();
