import { describe, expect, it } from "vitest";
import { emptyProfile } from "@/types/profile";
import { validateText } from "@/lib/resume/validate";

const profile = emptyProfile("prof_test");
profile.personal.fullName = "Sara Al-Hassan";
profile.personal.professionalTitle = "Operations Manager";
profile.personal.summary = "Operations manager with eight years of delivery experience.";

describe("resume validation", () => {
  it("accepts factual copy that only restates the profile", () => {
    const report = validateText(
      "I am an operations manager with eight years of delivery experience. I led a team of twenty-four across warehouse and transport.",
      profile,
      { allowTerms: ["Operations Manager", "Northwind Logistics"] },
    );
    expect(report.ok).toBe(true);
    expect(report.warnings).toEqual([]);
  });

  it("flags unsupported claims such as invented credentials", () => {
    const report = validateText("I hold a certified project management professional credential from the state board.", profile);
    expect(report.ok).toBe(false);
    expect(report.warnings.length).toBeGreaterThan(0);
  });

  it("does not flag trailing punctuation on supported proper nouns", () => {
    const p = emptyProfile("prof_punctuation");
    p.personal.fullName = "Sara Al-Hassan";
    p.personal.summary = "Operations leader across the GCC.";
    p.skills = [{ id: "skill_wms", name: "WMS", category: "tool", proficiency: "advanced", years: 4 }];
    p.languages = [{ id: "lang_ar", name: "Arabic", proficiency: "native" }];
    const report = validateText(
      "Experienced across the GCC. Skilled in WMS. Fluent in Arabic.",
      p,
      { allowTerms: ["Operations"] },
    );
    expect(report.warnings.filter((warning) => warning.code === "organization")).toEqual([]);
    expect(report.warnings.filter((warning) => warning.code === "skill")).toEqual([]);
  });
});
