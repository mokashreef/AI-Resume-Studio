import type { ActivityEntry, ApplicationStatus, CoverLetter, JobApplication } from "@/types/application";
import type { ResumeLanguage, ResumeStyle } from "@/types/resume";
import { defaultResumeStyle } from "@/types/resume";
import { getDatabase, queryOne } from "../client";
import { asString, newId, nowIso, parseJson } from "../helpers";

const mapApplication = (row: Record<string, unknown>): JobApplication => ({
  id: asString(row.id),
  company: asString(row.company),
  position: asString(row.position),
  jobUrl: asString(row.job_url),
  jobDescription: asString(row.job_description),
  status: (asString(row.status) || "interested") as ApplicationStatus,
  appliedAt: asString(row.applied_at),
  followUpAt: asString(row.follow_up_at),
  resumeId: row.resume_id ? asString(row.resume_id) : null,
  notes: asString(row.notes),
  createdAt: asString(row.created_at),
  updatedAt: asString(row.updated_at),
});

export interface ApplicationStats {
  total: number;
  byStatus: Record<ApplicationStatus, number>;
  active: number;
  interviewRate: number;
  last30Days: number;
}

export class ApplicationRepository {
  async list(): Promise<JobApplication[]> {
    const db = await getDatabase();
    const rows = await db.select("SELECT * FROM applications ORDER BY updated_at DESC");
    return rows.map(mapApplication);
  }

  async get(id: string): Promise<JobApplication | null> {
    const row = await queryOne("SELECT * FROM applications WHERE id = ?", [id]);
    return row ? mapApplication(row) : null;
  }

  async create(input: Partial<JobApplication>): Promise<JobApplication> {
    const db = await getDatabase();
    const now = nowIso();
    const application: JobApplication = {
      id: newId("app"),
      company: input.company ?? "",
      position: input.position ?? "",
      jobUrl: input.jobUrl ?? "",
      jobDescription: input.jobDescription ?? "",
      status: input.status ?? "interested",
      appliedAt: input.appliedAt ?? "",
      followUpAt: input.followUpAt ?? "",
      resumeId: input.resumeId ?? null,
      notes: input.notes ?? "",
      createdAt: now,
      updatedAt: now,
    };
    await db.execute(
      `INSERT INTO applications (id, company, position, job_url, job_description, status, applied_at, follow_up_at,
        resume_id, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        application.id,
        application.company,
        application.position,
        application.jobUrl,
        application.jobDescription,
        application.status,
        application.appliedAt,
        application.followUpAt,
        application.resumeId,
        application.notes,
        application.createdAt,
        application.updatedAt,
      ],
    );
    return application;
  }

  async save(application: JobApplication): Promise<JobApplication> {
    const db = await getDatabase();
    const updatedAt = nowIso();
    await db.execute(
      `UPDATE applications SET company = ?, position = ?, job_url = ?, job_description = ?, status = ?,
        applied_at = ?, follow_up_at = ?, resume_id = ?, notes = ?, updated_at = ? WHERE id = ?`,
      [
        application.company,
        application.position,
        application.jobUrl,
        application.jobDescription,
        application.status,
        application.appliedAt,
        application.followUpAt,
        application.resumeId,
        application.notes,
        updatedAt,
        application.id,
      ],
    );
    return { ...application, updatedAt };
  }

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    await db.execute("DELETE FROM applications WHERE id = ?", [id]);
  }

  async stats(): Promise<ApplicationStats> {
    const rows = await this.list();
    const byStatus = {
      interested: 0,
      preparing: 0,
      applied: 0,
      interview: 0,
      rejected: 0,
      accepted: 0,
    } satisfies Record<ApplicationStatus, number>;
    for (const row of rows) byStatus[row.status] += 1;
    const submitted = byStatus.applied + byStatus.interview + byStatus.rejected + byStatus.accepted;
    const cut = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return {
      total: rows.length,
      byStatus,
      active: byStatus.interested + byStatus.preparing + byStatus.applied + byStatus.interview,
      interviewRate: submitted === 0 ? 0 : Math.round(((byStatus.interview + byStatus.accepted) / submitted) * 100),
      last30Days: rows.filter((row) => new Date(row.createdAt).getTime() >= cut).length,
    };
  }
}

export const applicationRepository = new ApplicationRepository();

const mapCoverLetter = (row: Record<string, unknown>): CoverLetter => ({
  id: asString(row.id),
  applicationId: row.application_id ? asString(row.application_id) : null,
  resumeId: row.resume_id ? asString(row.resume_id) : null,
  title: asString(row.title),
  company: asString(row.company),
  targetRole: asString(row.target_role),
  language: (asString(row.language) || "en") as ResumeLanguage,
  jobDescription: asString(row.job_description),
  content: asString(row.content),
  style: { ...defaultResumeStyle, ...parseJson<Partial<ResumeStyle>>(row.style, {}) },
  createdAt: asString(row.created_at),
  updatedAt: asString(row.updated_at),
});

export class CoverLetterRepository {
  async list(): Promise<CoverLetter[]> {
    const db = await getDatabase();
    const rows = await db.select("SELECT * FROM cover_letters ORDER BY updated_at DESC");
    return rows.map(mapCoverLetter);
  }

  async get(id: string): Promise<CoverLetter | null> {
    const row = await queryOne("SELECT * FROM cover_letters WHERE id = ?", [id]);
    return row ? mapCoverLetter(row) : null;
  }

  async create(input: Partial<CoverLetter>): Promise<CoverLetter> {
    const db = await getDatabase();
    const now = nowIso();
    const letter: CoverLetter = {
      id: newId("cl"),
      applicationId: input.applicationId ?? null,
      resumeId: input.resumeId ?? null,
      title: input.title ?? "Cover letter",
      company: input.company ?? "",
      targetRole: input.targetRole ?? "",
      language: input.language ?? "en",
      jobDescription: input.jobDescription ?? "",
      content: input.content ?? "",
      style: { ...defaultResumeStyle, ...input.style },
      createdAt: now,
      updatedAt: now,
    };
    await db.execute(
      `INSERT INTO cover_letters (id, application_id, resume_id, title, company, target_role, language, job_description,
        content, style, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        letter.id,
        letter.applicationId,
        letter.resumeId,
        letter.title,
        letter.company,
        letter.targetRole,
        letter.language,
        letter.jobDescription,
        letter.content,
        JSON.stringify(letter.style),
        letter.createdAt,
        letter.updatedAt,
      ],
    );
    return letter;
  }

  async save(letter: CoverLetter): Promise<CoverLetter> {
    const db = await getDatabase();
    const updatedAt = nowIso();
    await db.execute(
      `UPDATE cover_letters SET title = ?, company = ?, target_role = ?, language = ?, job_description = ?,
        content = ?, style = ?, application_id = ?, resume_id = ?, updated_at = ? WHERE id = ?`,
      [
        letter.title,
        letter.company,
        letter.targetRole,
        letter.language,
        letter.jobDescription,
        letter.content,
        JSON.stringify(letter.style),
        letter.applicationId,
        letter.resumeId,
        updatedAt,
        letter.id,
      ],
    );
    return { ...letter, updatedAt };
  }

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    await db.execute("DELETE FROM cover_letters WHERE id = ?", [id]);
  }
}

export const coverLetterRepository = new CoverLetterRepository();

export class ActivityRepository {
  async log(entry: Omit<ActivityEntry, "id" | "createdAt">): Promise<void> {
    const db = await getDatabase();
    await db.execute(
      "INSERT INTO activity (id, type, title, detail, entity_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [newId("act"), entry.type, entry.title, entry.detail, entry.entityId, nowIso()],
    );
  }

  async list(limit = 12): Promise<ActivityEntry[]> {
    const db = await getDatabase();
    const rows = await db.select("SELECT * FROM activity ORDER BY created_at DESC LIMIT ?", [limit]);
    return rows.map((row) => ({
      id: asString(row.id),
      type: asString(row.type) as ActivityEntry["type"],
      title: asString(row.title),
      detail: asString(row.detail),
      entityId: row.entity_id ? asString(row.entity_id) : null,
      createdAt: asString(row.created_at),
    }));
  }

  async clear(): Promise<void> {
    const db = await getDatabase();
    await db.execute("DELETE FROM activity");
  }
}

export const activityRepository = new ActivityRepository();
