/**
 * Core career-profile domain model.
 *
 * Everything here is user-owned data. Optional fields stay optional so the app
 * never forces a degree, a job title, or any particular career path.
 */

export type ID = string;

export type Proficiency = "beginner" | "intermediate" | "advanced" | "expert" | "native";

export type SkillCategory = "technical" | "soft" | "tool" | "domain" | "language";

export type EducationKind = "degree" | "secondary" | "vocational" | "certificate" | "course" | "other";

export interface PersonalInfo {
  fullName: string;
  professionalTitle: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  portfolio: string;
  website: string;
  summary: string;
}

export interface Experience {
  id: ID;
  company: string;
  jobTitle: string;
  employmentType: string;
  location: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  responsibilities: string[];
  achievements: string[];
  technologies: string[];
}

export interface Education {
  id: ID;
  institution: string;
  qualification: string;
  fieldOfStudy: string;
  kind: EducationKind;
  location: string;
  startDate: string;
  endDate: string;
  description: string;
}

export interface Certification {
  id: ID;
  name: string;
  issuer: string;
  issueDate: string;
  credentialUrl: string;
  description: string;
}

export interface Skill {
  id: ID;
  name: string;
  category: SkillCategory;
  proficiency: Proficiency;
  years: number | null;
}

export interface Project {
  id: ID;
  name: string;
  description: string;
  role: string;
  technologies: string[];
  achievements: string[];
  projectUrl: string;
  repoUrl: string;
}

export interface Language {
  id: ID;
  name: string;
  proficiency: Proficiency;
}

export interface Profile {
  id: ID;
  personal: PersonalInfo;
  experiences: Experience[];
  education: Education[];
  certifications: Certification[];
  skills: Skill[];
  projects: Project[];
  languages: Language[];
  createdAt: string;
  updatedAt: string;
}

export const emptyPersonalInfo = (): PersonalInfo => ({
  fullName: "",
  professionalTitle: "",
  email: "",
  phone: "",
  location: "",
  linkedin: "",
  github: "",
  portfolio: "",
  website: "",
  summary: "",
});

export const emptyProfile = (id: ID): Profile => ({
  id,
  personal: emptyPersonalInfo(),
  experiences: [],
  education: [],
  certifications: [],
  skills: [],
  projects: [],
  languages: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

/** All collection keys that hold ordered profile items. */
export const PROFILE_COLLECTIONS = [
  "experiences",
  "education",
  "certifications",
  "skills",
  "projects",
  "languages",
] as const;

export type ProfileCollection = (typeof PROFILE_COLLECTIONS)[number];

export type ProfileItem = Profile[ProfileCollection][number];

export function profileCompletion(profile: Profile): number {
  const checks = [
    profile.personal.fullName.trim().length > 1,
    profile.personal.professionalTitle.trim().length > 1,
    profile.personal.email.trim().length > 3,
    profile.personal.phone.trim().length > 3,
    profile.personal.location.trim().length > 1,
    profile.personal.summary.trim().length > 40,
    profile.experiences.length > 0,
    profile.education.length > 0,
    profile.skills.length >= 3,
    profile.projects.length > 0,
    profile.languages.length > 0,
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}
