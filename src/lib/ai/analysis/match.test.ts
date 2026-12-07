import { describe, expect, it } from "vitest";
import { computeMatch, estimateExperienceYears, isSameSkill } from "./match";
import { testAnalysis, testProfile } from "./testProfile";

describe("profile matching", () => {
  it("distinguishes confirmed, partial, missing and unverified requirements", () => {
    const profile = testProfile();
    const match = computeMatch(profile, testAnalysis(), { language: "en" });

    expect(match.strengths.find((item) => item.label === "SQL")?.strength).toBe("strong");
    expect(match.missing.some((item) => item.label === "Kubernetes")).toBe(true);
    expect(match.unverified.some((item) => item.label === "work authorization")).toBe(true);
    expect(match.missing.some((item) => item.label === "work authorization")).toBe(false);
    expect(match.relevantExperienceIds).toContain("exp_1");
    expect(match.score).toBeGreaterThan(0);
    expect(match.score).toBeLessThanOrEqual(98);
  });

  it("does not claim a related skill", () => {
    const profile = testProfile();
    const match = computeMatch(
      profile,
      testAnalysis({
        requiredSkills: ["Kubernetes"],
        preferredSkills: [],
        requiredYears: null,
        education: [],
        languageRequirements: [],
      }),
    );
    expect(match.strengths.some((item) => item.label === "Kubernetes")).toBe(false);
    expect(match.missing.some((item) => item.label === "Kubernetes")).toBe(true);
    // Docker is in the profile, but it is not evidence for Kubernetes.
    expect(isSameSkill("Kubernetes", "Docker")).toBe(false);
  });

  it("rejects an AI quote that supports only a related skill", () => {
    const profile = testProfile();
    const match = computeMatch(
      profile,
      testAnalysis({
        requiredSkills: ["Kubernetes"],
        preferredSkills: [],
        requiredYears: null,
        education: [],
        languageRequirements: [],
      }),
      {
        aiMatches: [
          {
            index: 0,
            strength: "confirmed",
            evidence: [{ id: "exp_1", quote: "Docker" }],
          },
        ],
      },
    );
    expect(match.missing.some((item) => item.label === "Kubernetes")).toBe(true);
  });

  it("accepts an AI quote only when it exists in the profile and supports the requirement", () => {
    const profile = testProfile();
    const analysis = testAnalysis({
      requiredSkills: ["reporting"],
      preferredSkills: [],
      requiredYears: null,
      education: [],
      languageRequirements: [],
    });

    const accepted = computeMatch(profile, analysis, {
      aiMatches: [
        {
          index: 0,
          strength: "confirmed",
          evidence: [{ id: "exp_2", quote: "Reported weekly volume and cost metrics." }],
        },
      ],
    });
    const reporting = accepted.strengths.find((item) => item.label === "reporting");
    expect(reporting?.strength).toBe("partial"); // prose evidence cannot become "confirmed"
    expect(reporting?.evidenceIds).toContain("exp_2");

    const missingId = computeMatch(profile, analysis, {
      aiMatches: [
        {
          index: 0,
          strength: "partial",
          evidence: [{ id: "exp_missing", quote: "Reported weekly volume and cost metrics." }],
        },
      ],
    });
    expect(missingId.missing.some((item) => item.label === "reporting")).toBe(true);
  });

  it("never downgrades a deterministic partial match", () => {
    const profile = testProfile();
    const analysis = testAnalysis({
      requiredSkills: ["logistics"],
      preferredSkills: [],
      requiredYears: null,
      education: [],
      languageRequirements: [],
    });
    const match = computeMatch(profile, analysis, {
      aiMatches: [
        {
          index: 0,
          strength: "confirmed",
          evidence: [{ id: "exp_1", quote: "Northwind Logistics" }],
        },
      ],
    });
    expect(match.strengths.find((item) => item.label === "logistics")?.strength).toBe("partial");
  });

  it("counts overlapping roles once and never overstates tenure", () => {
    const profile = testProfile();
    profile.experiences = [
      {
        id: "a",
        company: "A",
        jobTitle: "",
        employmentType: "",
        location: "",
        startDate: "2020-01",
        endDate: "2022-01",
        isCurrent: false,
        responsibilities: [],
        achievements: [],
        technologies: [],
      },
      {
        id: "b",
        company: "B",
        jobTitle: "",
        employmentType: "",
        location: "",
        startDate: "2021-01",
        endDate: "2023-01",
        isCurrent: false,
        responsibilities: [],
        achievements: [],
        technologies: [],
      },
    ];
    expect(estimateExperienceYears(profile)).toBe(3);
  });

  it("does not penalise requirements that need manual confirmation", () => {
    const profile = testProfile();
    const baseline = testAnalysis({
      requiredSkills: ["SQL", "Kubernetes"],
      preferredSkills: [],
      requiredYears: null,
      education: [],
      languageRequirements: [],
    });
    const withUnverified = testAnalysis({
      requiredSkills: ["SQL", "Kubernetes", "work authorization"],
      preferredSkills: [],
      requiredYears: null,
      education: [],
      languageRequirements: [],
    });
    const missing = testAnalysis({
      requiredSkills: ["SQL", "Kubernetes", "Terraform"],
      preferredSkills: [],
      requiredYears: null,
      education: [],
      languageRequirements: [],
    });
    expect(computeMatch(profile, baseline).score).toBe(computeMatch(profile, withUnverified).score);
    expect(computeMatch(profile, missing).score).toBeLessThan(computeMatch(profile, baseline).score);
  });

  it("does not confirm a 5+ year requirement when the dates show less", () => {
    const profile = testProfile();
    profile.experiences = [profile.experiences[0]!];
    const match = computeMatch(
      profile,
      testAnalysis({
        requiredSkills: [],
        preferredSkills: [],
        requiredYears: 5,
        education: [],
        languageRequirements: [],
      }),
    );
    const years = match.missing.find((item) => item.label === "5+ years of experience");
    expect(years?.strength).toBe("missing");
    expect(years?.detail).toContain("only");
    expect(match.strengths.some((item) => item.label === "5+ years of experience")).toBe(false);
  });

  it("matches expanded skill names through their parenthetical alias", () => {
    expect(isSameSkill("Warehouse Management Systems (WMS)", "WMS")).toBe(true);
    expect(isSameSkill("Enterprise Resource Planning (ERP) systems", "ERP")).toBe(true);
    expect(isSameSkill("WMS", "ERP")).toBe(false);

    const profile = testProfile();
    profile.skills.push({
      id: "skill_wms",
      name: "WMS",
      category: "tool",
      proficiency: "advanced",
      years: 4,
    });
    const match = computeMatch(
      profile,
      testAnalysis({
        requiredSkills: ["Warehouse Management Systems (WMS)"],
        preferredSkills: [],
        requiredYears: null,
        education: [],
        languageRequirements: [],
      }),
    );
    expect(
      match.strengths.find((item) => item.label === "Warehouse Management Systems (WMS)")?.strength,
    ).toBe("strong");
  });

  it("treats a compound requirement as partial when only one part is evidenced", () => {
    const profile = testProfile();
    profile.skills.push({
      id: "skill_wms",
      name: "WMS",
      category: "tool",
      proficiency: "advanced",
      years: 4,
    });
    const match = computeMatch(
      profile,
      testAnalysis({
        requiredSkills: ["WMS and ERP systems"],
        preferredSkills: [],
        requiredYears: null,
        education: [],
        languageRequirements: [],
      }),
    );
    const item = match.strengths.find((entry) => entry.label === "WMS and ERP systems");
    expect(item?.strength).toBe("partial");
    expect(match.missing.some((entry) => entry.label === "WMS and ERP systems")).toBe(false);
  });

  it("matches people leadership from truthful team experience", () => {
    const match = computeMatch(
      testProfile(),
      testAnalysis({
        requiredSkills: ["team management experience"],
        preferredSkills: [],
        requiredYears: null,
        education: [],
        languageRequirements: [],
      }),
    );
    const item = match.strengths.find((entry) => entry.label === "team management experience");
    expect(item?.strength).toBe("partial");
    expect(item?.evidenceIds).toContain("exp_1");
  });

  it("removes duplicate years/education/language requirements instead of showing evidence and gaps together", () => {
    const match = computeMatch(
      testProfile(),
      testAnalysis({
        requiredSkills: [
          "5+ years logistics operations management",
          "Bachelor's degree in business or supply chain",
          "Arabic and English fluency",
        ],
        preferredSkills: [],
        requiredYears: 5,
        education: ["Bachelor's degree in Business Administration, Supply Chain, or related field"],
        languageRequirements: ["Arabic", "English"],
      }),
    );
    const conflicting = match.missing.filter((item) =>
      match.strengths.some((strength) => strength.label === item.label),
    );
    expect(conflicting).toHaveLength(0);
    expect(match.missing.some((item) => /5\+ years logistics operations management/i.test(item.label))).toBe(false);
    expect(match.strengths.some((item) => item.label === "5+ years of experience")).toBe(true);
    expect(match.strengths.some((item) => item.label === "Education requirement")).toBe(true);
    expect(match.strengths.some((item) => item.label === "English")).toBe(true);
    expect(match.missing.some((item) => item.label === "Arabic")).toBe(true);
  });
});
