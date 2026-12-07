// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildResumeTxt, buildCoverLetterTxt } from "@/lib/documents/txt";
import { buildResumeDocx } from "@/lib/documents/docx";
import { exportFileName } from "@/lib/documents/export";
import { exportError } from "@/features/shared/errors";
import type { ResumeDocument } from "@/types/resume";

const document: ResumeDocument = {
  basics: {
    fullName: "Sara Al-Hassan",
    title: "Operations Manager",
    email: "sara@example.com",
    phone: "+971 50 123 4567",
    location: "Dubai",
    links: [],
  },
  sections: [
    {
      id: "sec_summary",
      type: "summary",
      title: "Professional Summary",
      visible: true,
      text: "Operations manager with eight years of delivery experience.",
    },
  ],
  meta: {
    language: "en",
    dir: "ltr",
    targetRole: "Operations Manager",
    company: "",
    generatedAt: new Date().toISOString(),
    source: "local",
    profileId: null,
  },
};

describe("document text export", () => {
  it("renders plain text resumes with basics and section headings", () => {
    const text = buildResumeTxt(document);
    expect(text).toContain("Sara Al-Hassan");
    expect(text).toContain("Operations Manager");
    expect(text).toMatch(/professional summary/i);
  });

  it("renders cover letter plain text", () => {
    const text = buildCoverLetterTxt(
      {
        id: "cl_1",
        applicationId: null,
        resumeId: null,
        title: "Cover letter",
        company: "Northwind Logistics",
        targetRole: "Operations Manager",
        language: "en",
        jobDescription: "Led warehouse and transport operations.",
        content: "Dear Hiring Manager, I am writing to apply.",
        style: {
          templateId: "ats-minimal",
          fontFamily: "sans",
          fontSize: 9.6,
          lineHeight: 1.4,
          sectionGap: 12,
          pageMargin: 15,
          accentColor: "#1c1f1d",
          textColor: "#1b1f1d",
          headingStyle: "underline",
          headingCase: "upper",
          showDivider: true,
          density: "balanced",
        },
        createdAt: "",
        updatedAt: "",
      },
      document.basics,
    );
    expect(text).toContain("Dear Hiring Manager,");
  });
});

describe("document export helpers", () => {
  it("derives readable export file names", () => {
    expect(
      exportFileName({ kind: "resume", fullName: "Sara Al-Hassan", targetRole: "Operations Manager", company: "Northwind Logistics" }),
    ).toBe("sara-al-hassan-northwind-logistics-operations-manager");
    expect(
      exportFileName({ kind: "cover-letter", fullName: "Sara Al-Hassan", company: "Northwind Logistics" }),
    ).toBe("sara-al-hassan-northwind-logistics");
  });

  it("keeps export failures readable", () => {
    const t = (key: string) => `translation:${key}`;
    expect(exportError(new Error("boom"), t)).toBe("boom");
    expect(exportError(new Error(""), t)).toBe("translation:export.failed");
    expect(exportError(null, t)).toBe("translation:export.failed");
  });

  it("exports docx bytes from a document", async () => {
    const bytes = await buildResumeDocx(document, {
      templateId: "ats-minimal",
      fontFamily: "sans",
      fontSize: 9.6,
      lineHeight: 1.4,
      sectionGap: 12,
      pageMargin: 15,
      accentColor: "#1c1f1d",
      textColor: "#1b1f1d",
      headingStyle: "underline",
      headingCase: "upper",
      showDivider: true,
      density: "balanced",
    });
    expect(bytes).toBeTruthy();
  });
});
