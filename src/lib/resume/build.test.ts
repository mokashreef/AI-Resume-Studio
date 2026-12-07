// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { TEMPLATES, buildBasics, buildResumeDocument, styleForTemplate } from "@/lib/resume/build";
import { emptyProfile } from "@/types/profile";
import { defaultResumeStyle } from "@/types/resume";

const profile = {
  ...emptyProfile("prof_test"),
  id: "prof_test",
  personal: {
    ...emptyProfile("prof_test").personal,
    fullName: "Sara Al-Hassan",
    professionalTitle: "Operations Manager",
    email: "sara@example.com",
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
  skills: [
    { id: "skill_1", name: "Operations", category: "technical" as const, proficiency: "advanced" as const, years: 8 },
    { id: "skill_2", name: "Process improvement", category: "technical" as const, proficiency: "intermediate" as const, years: 6 },
  ],
  projects: [],
  languages: [],
};

describe("resume build", () => {
  it("exposes seven distinct templates", () => {
    expect(TEMPLATES).toHaveLength(7);
    expect(new Set(TEMPLATES.map((template) => template.id)).size).toBe(7);
    expect(TEMPLATES.filter((template) => template.atsSafe)).toHaveLength(6);
  });

  it("applies the default style of each template", () => {
    const style = styleForTemplate("technical-developer");
    expect(style.templateId).toBe("technical-developer");
    expect(style.fontFamily).toBe("mono");
    expect(style.density).toBe("compact");
    expect(style.headingStyle).toBe("accent-bar");
  });

  it("builds a document from the profile facts only", () => {
    const document = buildResumeDocument(profile, {
      language: "en",
      targetRole: "Senior Operations Manager",
      company: "Northwind Logistics",
      jobDescription: "Lead operations teams and improve delivery reliability.",
      customization: "",
      length: "one",
      source: "local",
    });
    expect(document.basics.fullName).toBe("Sara Al-Hassan");
    expect(document.sections.map((section) => section.type)).toEqual(["summary", "experience", "skills"]);
    expect(document.meta.language).toBe("en");
    expect(document.meta.dir).toBe("ltr");
    expect(document.meta.source).toBe("local");
  });

  it("builds english basics with normalized links", () => {
    const basics = buildBasics(profile);
    expect(basics.fullName).toBe("Sara Al-Hassan");
    expect(basics.email).toBe("sara@example.com");
    expect(basics.links).toEqual([]);
  });

  it("exposes the default style shape", () => {
    expect(defaultResumeStyle.templateId).toBe("ats-minimal");
  });
});
