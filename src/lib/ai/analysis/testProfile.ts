import type { JobAnalysis } from "@/types/analysis";
import type { Profile } from "@/types/profile";
import { emptyProfile } from "@/types/profile";

/** Shared fixture for analysis tests. All facts are fictional. */
export function testProfile(): Profile {
  const profile = emptyProfile("prof_test");
  return {
    ...profile,
    personal: {
      ...profile.personal,
      fullName: "Sara Al-Hassan",
      professionalTitle: "Senior Operations Manager",
      location: "Dubai",
      summary: "Operations leader with eight years of logistics and analytics experience.",
    },
    skills: [
      { id: "skill_sql", name: "SQL", category: "technical", proficiency: "advanced", years: 5 },
      { id: "skill_docker", name: "Docker", category: "tool", proficiency: "intermediate", years: 2 },
    ],
    experiences: [
      {
        id: "exp_1",
        company: "Northwind Logistics",
        jobTitle: "Senior Operations Manager",
        employmentType: "Full-time",
        location: "Dubai",
        startDate: "2021-01",
        endDate: "2025-11",
        isCurrent: false,
        responsibilities: ["Led a team of 24 across warehouse and transport.", "Built SQL dashboards for daily operations."],
        achievements: ["Cut delivery delays by 31%."],
        technologies: ["SQL", "Docker"],
      },
      {
        id: "exp_2",
        company: "Cedar Freight",
        jobTitle: "Operations Analyst",
        employmentType: "Full-time",
        location: "Dubai",
        startDate: "2018-01",
        endDate: "2021-01",
        isCurrent: false,
        responsibilities: ["Reported weekly volume and cost metrics."],
        achievements: [],
        technologies: ["SQL"],
      },
    ],
    education: [
      {
        id: "edu_1",
        institution: "Gulf University",
        qualification: "Bachelor of Science",
        fieldOfStudy: "Logistics",
        kind: "degree",
        location: "Dubai",
        startDate: "2013-09",
        endDate: "2017-06",
        description: "",
      },
    ],
    languages: [{ id: "lang_en", name: "English", proficiency: "native" }],
    projects: [],
    certifications: [],
  };
}

export function testAnalysis(overrides: Partial<JobAnalysis> = {}): JobAnalysis {
  return {
    jobTitle: "Senior Operations Manager",
    company: "Acme Logistics",
    seniority: "Senior",
    employmentType: "Full-time",
    location: "Dubai",
    requiredYears: 5,
    requiredSkills: ["SQL", "Kubernetes", "team leadership", "work authorization"],
    preferredSkills: ["Python"],
    education: ["Bachelor's degree"],
    responsibilities: ["Lead warehouse operations"],
    technicalRequirements: [],
    keywords: ["SQL", "Kubernetes", "logistics", "team leadership"],
    languageRequirements: ["English"],
    summary: "Operations role.",
    ...overrides,
  };
}
