import type { ID } from "./profile";
import type { ResumeLanguage, ResumeStyle } from "./resume";

export type ApplicationStatus = "interested" | "preparing" | "applied" | "interview" | "rejected" | "accepted";

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  "interested",
  "preparing",
  "applied",
  "interview",
  "rejected",
  "accepted",
];

export interface JobApplication {
  id: ID;
  company: string;
  position: string;
  jobUrl: string;
  jobDescription: string;
  status: ApplicationStatus;
  appliedAt: string;
  followUpAt: string;
  resumeId: ID | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CoverLetter {
  id: ID;
  applicationId: ID | null;
  resumeId: ID | null;
  title: string;
  company: string;
  targetRole: string;
  language: ResumeLanguage;
  jobDescription: string;
  content: string;
  style: ResumeStyle;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEntry {
  id: ID;
  type: "resume" | "application" | "profile" | "import" | "cover-letter" | "analysis";
  title: string;
  detail: string;
  entityId: string | null;
  createdAt: string;
}

export const statusTone: Record<ApplicationStatus, string> = {
  interested: "bg-[var(--color-line)]/60 text-[var(--color-ink-soft)]",
  preparing: "bg-[var(--color-warning-soft)] text-[var(--color-warning)]",
  applied: "bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
  interview: "bg-[var(--color-copper-soft)] text-[var(--color-copper)]",
  rejected: "bg-[var(--color-danger-soft)] text-[var(--color-danger)]",
  accepted: "bg-[var(--color-success-soft)] text-[var(--color-success)]",
};
