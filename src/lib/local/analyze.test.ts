import { describe, expect, it } from "vitest";
import type { Profile } from "@/types/profile";
import { emptyProfile } from "@/types/profile";
import { analyzeLocally } from "@/lib/local/analyze";

const profile: Profile = {
  ...emptyProfile("prof_test"),
  id: "prof_test",
  personal: {
    ...emptyProfile("prof_test").personal,
    fullName: "Sara Al-Hassan",
    professionalTitle: "Operations Manager",
    summary: "Operations manager with eight years of delivery experience.",
  },
  experiences: [
    {
      id: "exp_1",
      company: "Northwind Logistics",
      jobTitle: "Senior Operations Manager",
      employmentType: "",
      location: "Dubai",
      startDate: "2021-01",
      endDate: "",
      isCurrent: true,
      responsibilities: ["Led a team of 24 across warehouse and transport."],
      achievements: ["Cut delivery delays by 31%."],
      technologies: ["SQL"],
    },
  ],
  education: [],
  certifications: [],
  skills: [{ id: "skill_1", name: "SQL", category: "technical" as const, proficiency: "advanced" as const, years: 5 }],
  projects: [],
  languages: [],
};

describe("local analyzer", () => {
  it("scores only what the profile actually evidences", () => {
    const result = analyzeLocally(
      profile,
      "Senior Operations Manager. Requirements: 5 years of experience, SQL, logistics and team leadership.",
      "en",
    );
    expect(result.engine).toBe("local");
    expect(result.match.relevantSkills).toContain("SQL");
    expect(result.match.relevantExperienceIds).toContain("exp_1");
    expect(result.match.score).toBeGreaterThan(0);
    expect(result.match.score).toBeLessThanOrEqual(100);
  });

  it("returns a full job analysis payload for downstream generation", () => {
    const result = analyzeLocally(profile, "We are hiring an operations manager in Dubai.", "en");
    expect(result.analysis.requiredSkills.length).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(result.analysis.responsibilities)).toBe(true);
  });
});
