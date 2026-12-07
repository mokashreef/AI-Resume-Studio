import type {
  Certification,
  Education,
  EducationKind,
  Experience,
  Language,
  Profile,
  Project,
  Skill,
  SkillCategory,
  Proficiency,
} from "@/types/profile";
import { emptyProfile } from "@/types/profile";
import { getDatabase, queryOne, type SqlDatabase, type SqlRow } from "../client";
import { asBool, asNullableNumber, asNumber, asString, newId, nowIso, parseJson } from "../helpers";

const MAPPER_VERSION = 1;

function toStringArray(value: unknown): string[] {
  const parsed = parseJson<unknown>(value, []);
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
}

function mapProfile(row: SqlRow): Profile {
  return {
    id: asString(row.id),
    personal: {
      fullName: asString(row.full_name),
      professionalTitle: asString(row.professional_title),
      email: asString(row.email),
      phone: asString(row.phone),
      location: asString(row.location),
      linkedin: asString(row.linkedin_url),
      github: asString(row.github_url),
      portfolio: asString(row.portfolio_url),
      website: asString(row.website_url),
      summary: asString(row.summary),
    },
    experiences: [],
    education: [],
    certifications: [],
    skills: [],
    projects: [],
    languages: [],
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

const mapExperience = (row: SqlRow): Experience => ({
  id: asString(row.id),
  company: asString(row.company),
  jobTitle: asString(row.job_title),
  employmentType: asString(row.employment_type),
  location: asString(row.location),
  startDate: asString(row.start_date),
  endDate: asString(row.end_date),
  isCurrent: asBool(row.is_current),
  responsibilities: toStringArray(row.responsibilities),
  achievements: toStringArray(row.achievements),
  technologies: toStringArray(row.technologies),
});

const mapEducation = (row: SqlRow): Education => ({
  id: asString(row.id),
  institution: asString(row.institution),
  qualification: asString(row.qualification),
  fieldOfStudy: asString(row.field_of_study),
  kind: (asString(row.kind) || "degree") as EducationKind,
  location: asString(row.location),
  startDate: asString(row.start_date),
  endDate: asString(row.end_date),
  description: asString(row.description),
});

const mapCertification = (row: SqlRow): Certification => ({
  id: asString(row.id),
  name: asString(row.name),
  issuer: asString(row.issuer),
  issueDate: asString(row.issue_date),
  credentialUrl: asString(row.credential_url),
  description: asString(row.description),
});

const mapSkill = (row: SqlRow): Skill => ({
  id: asString(row.id),
  name: asString(row.name),
  category: (asString(row.category) || "technical") as SkillCategory,
  proficiency: (asString(row.proficiency) || "intermediate") as Proficiency,
  years: asNullableNumber(row.years),
});

const mapProject = (row: SqlRow): Project => ({
  id: asString(row.id),
  name: asString(row.name),
  description: asString(row.description),
  role: asString(row.role),
  technologies: toStringArray(row.technologies),
  achievements: toStringArray(row.achievements),
  projectUrl: asString(row.project_url),
  repoUrl: asString(row.repo_url),
});

const mapLanguage = (row: SqlRow): Language => ({
  id: asString(row.id),
  name: asString(row.name),
  proficiency: (asString(row.proficiency) || "intermediate") as Proficiency,
});

export const ACTIVE_PROFILE_KEY = "activeProfileId";

export class ProfileRepository {
  async list(): Promise<Profile[]> {
    const db = await getDatabase();
    const rows = await db.select("SELECT * FROM profiles ORDER BY is_default DESC, created_at ASC");
    return Promise.all(rows.map((row) => this.hydrate(mapProfile(row), db)));
  }

  async get(id: string): Promise<Profile | null> {
    const db = await getDatabase();
    const row = await queryOne("SELECT * FROM profiles WHERE id = ?", [id]);
    return row ? this.hydrate(mapProfile(row), db) : null;
  }

  async getActive(): Promise<Profile> {
    const db = await getDatabase();
    const setting = await queryOne<{ value: string }>("SELECT value FROM settings WHERE key = ?", [
      ACTIVE_PROFILE_KEY,
    ]);
    if (setting?.value) {
      const profile = await this.get(setting.value);
      if (profile) return profile;
    }
    const first = await queryOne("SELECT * FROM profiles ORDER BY is_default DESC, created_at ASC LIMIT 1");
    if (first) return this.hydrate(mapProfile(first), db);
    return this.create(undefined);
  }

  async setActive(id: string): Promise<void> {
    const db = await getDatabase();
    await db.execute(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [ACTIVE_PROFILE_KEY, id],
    );
  }

  async create(name?: string): Promise<Profile> {
    const db = await getDatabase();
    const profile = emptyProfile(newId("prof"));
    if (name) profile.personal.fullName = name;
    const count = await queryOne<{ count: number }>("SELECT COUNT(*) AS count FROM profiles");
    await db.execute(
      `INSERT INTO profiles (id, full_name, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [profile.id, profile.personal.fullName, (count?.count ?? 0) === 0 ? 1 : 0, profile.createdAt, profile.updatedAt],
    );
    await this.setActive(profile.id);
    return profile;
  }

  async save(profile: Profile): Promise<Profile> {
    const db = await getDatabase();
    const updatedAt = nowIso();
    const p = profile.personal;
    await db.batch([
      {
        sql: `UPDATE profiles SET full_name = ?, professional_title = ?, email = ?, phone = ?, location = ?,
              linkedin_url = ?, github_url = ?, portfolio_url = ?, website_url = ?, summary = ?, updated_at = ?
              WHERE id = ?`,
        params: [
          p.fullName,
          p.professionalTitle,
          p.email,
          p.phone,
          p.location,
          p.linkedin,
          p.github,
          p.portfolio,
          p.website,
          p.summary,
          updatedAt,
          profile.id,
        ],
      },
      ...this.childDeleteStatements(profile.id),
      ...this.childInsertStatements(profile),
    ]);
    return { ...profile, updatedAt };
  }

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    await db.batch([{ sql: "DELETE FROM profiles WHERE id = ?", params: [id] }]);
  }

  async count(): Promise<number> {
    const row = await queryOne<{ count: number }>("SELECT COUNT(*) AS count FROM profiles");
    return asNumber(row?.count);
  }

  private async hydrate(profile: Profile, db: SqlDatabase): Promise<Profile> {
    const [experiences, education, certifications, skills, projects, languages] = await Promise.all([
      db.select("SELECT * FROM experiences WHERE profile_id = ? ORDER BY position ASC", [profile.id]),
      db.select("SELECT * FROM education WHERE profile_id = ? ORDER BY position ASC", [profile.id]),
      db.select("SELECT * FROM certifications WHERE profile_id = ? ORDER BY position ASC", [profile.id]),
      db.select("SELECT * FROM skills WHERE profile_id = ? ORDER BY position ASC", [profile.id]),
      db.select("SELECT * FROM projects WHERE profile_id = ? ORDER BY position ASC", [profile.id]),
      db.select("SELECT * FROM languages WHERE profile_id = ? ORDER BY position ASC", [profile.id]),
    ]);
    return {
      ...profile,
      experiences: experiences.map(mapExperience),
      education: education.map(mapEducation),
      certifications: certifications.map(mapCertification),
      skills: skills.map(mapSkill),
      projects: projects.map(mapProject),
      languages: languages.map(mapLanguage),
    };
  }

  private childDeleteStatements(profileId: string) {
    return ["experiences", "education", "certifications", "skills", "projects", "languages"].map((table) => ({
      sql: `DELETE FROM ${table} WHERE profile_id = ?`,
      params: [profileId],
    }));
  }

  private childInsertStatements(profile: Profile) {
    const statements: { sql: string; params: (string | number | null)[] }[] = [];
    profile.experiences.forEach((item, position) => {
      statements.push({
        sql: `INSERT INTO experiences (id, profile_id, company, job_title, employment_type, location, start_date,
              end_date, is_current, responsibilities, achievements, technologies, position)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          item.id,
          profile.id,
          item.company,
          item.jobTitle,
          item.employmentType,
          item.location,
          item.startDate,
          item.endDate,
          item.isCurrent ? 1 : 0,
          JSON.stringify(item.responsibilities),
          JSON.stringify(item.achievements),
          JSON.stringify(item.technologies),
          position,
        ],
      });
    });
    profile.education.forEach((item, position) => {
      statements.push({
        sql: `INSERT INTO education (id, profile_id, institution, qualification, field_of_study, kind, location,
              start_date, end_date, description, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          item.id,
          profile.id,
          item.institution,
          item.qualification,
          item.fieldOfStudy,
          item.kind,
          item.location,
          item.startDate,
          item.endDate,
          item.description,
          position,
        ],
      });
    });
    profile.certifications.forEach((item, position) => {
      statements.push({
        sql: `INSERT INTO certifications (id, profile_id, name, issuer, issue_date, credential_url, description, position)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [item.id, profile.id, item.name, item.issuer, item.issueDate, item.credentialUrl, item.description, position],
      });
    });
    profile.skills.forEach((item, position) => {
      statements.push({
        sql: `INSERT INTO skills (id, profile_id, name, category, proficiency, years, position)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [item.id, profile.id, item.name, item.category, item.proficiency, item.years, position],
      });
    });
    profile.projects.forEach((item, position) => {
      statements.push({
        sql: `INSERT INTO projects (id, profile_id, name, description, role, technologies, achievements, project_url,
              repo_url, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          item.id,
          profile.id,
          item.name,
          item.description,
          item.role,
          JSON.stringify(item.technologies),
          JSON.stringify(item.achievements),
          item.projectUrl,
          item.repoUrl,
          position,
        ],
      });
    });
    profile.languages.forEach((item, position) => {
      statements.push({
        sql: `INSERT INTO languages (id, profile_id, name, proficiency, position) VALUES (?, ?, ?, ?, ?)`,
        params: [item.id, profile.id, item.name, item.proficiency, position],
      });
    });
    return statements;
  }
}

export const profileRepository = new ProfileRepository();
void MAPPER_VERSION;
