import { describe, expect, it, vi } from "vitest";
vi.mock("pdfjs-dist", async () => await import("pdfjs-dist/legacy/build/pdf.mjs"));

import { readFileSync } from "node:fs";
import { extractFileText } from "@/lib/import/extract";
import { parseCvLocally } from "@/lib/import/parseText";

function fileOf(name: string, type = "application/pdf"): File {
  const bytes = readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url));
  return new File([bytes], name, { type });
}

/** The realistic Arabic profile that triggered the reported misclassification. */
const ARABIC_PROFILE = `
محمد أبو خشريف
مهندس برمجيات

البريد الإلكتروني: mohammad.abu@example.com
الهاتف: +962 79 123 4567
الموقع: عمّان، الأردن
GitHub: https://github.com/mokashreef
معرض الأعمال: https://mohammad.code-elta6ur.com

الملخص المهني
مهندس برمجيات بخبرة في تطوير الويب وتقنيات الذكاء الاصطناعي.

الخبرة العملية
مهندس برمجيات | شركة الحلول الذكية | 2019 - 2024
- قيادة فريق من خمسة مطورين لبناء منصة تجارة إلكترونية.
- تطوير خدمات مصغرة باستخدام Node.js وDocker.

التعليم
شهادة الثانوية العامة

المهارات التقنية
JavaScript, TypeScript, React, Node.js, SQL, Git

المشاريع
نظام إدارة المحتوى — https://github.com/mokashreef/cms

اللغات
العربية (اللغة الأم)، الإنجليزية (متقدم)

الاهتمامات المهنية
الذكاء الاصطناعي، ريادة الأعمال

التعلم الذاتي
دورات عبر الإنترنت

تعليمات للسيرة الذاتية
ركز على الإنجازات القابلة للقياس.

معلومات يجب إكمالها لاحقاً
- تاريخ بدء العمل بالبرمجة
- أسماء الشركات التي عملت معها
- تواريخ تقريبية للمشاريع
- تفاصيل إضافية عن مشاريع العملاء
- المهام الدقيقة في المشاريع
`;

const ENGLISH_RESUME = `
Alex Johnson
Senior Frontend Engineer
alex.johnson@example.com | +1 555 010 2030 | https://github.com/alexj | https://alexj.dev

Professional Summary
Frontend engineer focused on accessible, performant web applications.

Work Experience
Senior Frontend Engineer | Acme Corp | 2021 - 2024
- Led a team of four to rebuild the design system in React and TypeScript.
- Reduced page load time by 40%.

Education
BSc Computer Science, University of Manchester, 2017

Technical Skills
JavaScript, TypeScript, React, Node.js, GraphQL, SQL, Git

Projects
Design Tokens CLI | https://github.com/alexj/tokens

Certifications
AWS Certified Developer - Associate, 2022

Languages
English (native), Spanish (intermediate)
`;

describe("parseCvLocally classification", () => {
  it("correctly classifies the reported Arabic profile", () => {
    const draft = parseCvLocally(ARABIC_PROFILE, "profile.txt", "txt");
    const proposal = draft.proposal;

    // Contact extracted.
    expect(proposal.personal.fullName).toBe("محمد أبو خشريف");
    expect(proposal.personal.email).toBe("mohammad.abu@example.com");
    expect(proposal.personal.github).toContain("github.com/mokashreef");

    // Experience, education, skills and projects recognized.
    expect(proposal.experiences.length).toBeGreaterThan(0);
    expect(proposal.experiences[0]?.jobTitle).toBe("مهندس برمجيات");
    expect(proposal.education.length).toBeGreaterThan(0);
    expect(proposal.education[0]?.kind).toBe("secondary");
    expect(proposal.skills.length).toBeGreaterThan(0);
    expect(proposal.projects.length).toBeGreaterThan(0);

    // The critical fix: prompts and missing-info reminders are never certs.
    expect(proposal.certifications).toHaveLength(0);

    // Missing-info and AI instructions are preserved, not discarded.
    expect(proposal.unclassified).toEqual(
      expect.arrayContaining([
        "تاريخ بدء العمل بالبرمجة",
        "أسماء الشركات التي عملت معها",
        "تواريخ تقريبية للمشاريع",
        "المهام الدقيقة في المشاريع",
        "ركز على الإنجازات القابلة للقياس.",
      ]),
    );
  });

  it("classifies an English resume into the right sections", () => {
    const draft = parseCvLocally(ENGLISH_RESUME, "resume.txt", "txt");
    const proposal = draft.proposal;

    expect(proposal.personal.fullName).toBe("Alex Johnson");
    expect(proposal.personal.email).toBe("alex.johnson@example.com");
    expect(proposal.experiences.length).toBeGreaterThan(0);
    expect(proposal.experiences[0]?.jobTitle).toContain("Senior Frontend Engineer");
    expect(proposal.education.length).toBeGreaterThan(0);
    expect(proposal.skills.length).toBeGreaterThan(0);
    expect(proposal.projects.length).toBeGreaterThan(0);
    expect(proposal.certifications.length).toBeGreaterThan(0);
    expect(proposal.certifications[0]?.name).toContain("AWS Certified Developer");
    expect(proposal.languages.length).toBeGreaterThan(0);
  });

  it("keeps certifications empty when the source has none", () => {
    const text = `
Noor Ali
مهندس بيانات

بيانات الاتصال
noor.ali@example.com | +971 50 555 0188

الخبرة العملية
مهندس بيانات | شركة البيانات الذكية | 2019 - 2024

المهارات
Python, SQL, Spark
`;
    const draft = parseCvLocally(text, "noor.txt", "txt");
    expect(draft.proposal.certifications).toHaveLength(0);
    expect(draft.proposal.experiences.length).toBeGreaterThan(0);
    expect(draft.proposal.skills.length).toBeGreaterThan(0);
  });

  it("recognizes education without a graduation date", () => {
    const text = `
لينة
التعليم
شهادة الثانوية العامة
`;
    const draft = parseCvLocally(text, "edu.txt", "txt");
    expect(draft.proposal.education.length).toBeGreaterThan(0);
    expect(draft.proposal.education[0]?.kind).toBe("secondary");
    expect(draft.proposal.education[0]?.endDate).toBe("");
  });

  it("classifies projects instead of inventing employment", () => {
    const text = `
Sami
المشاريع
منصة التعلم الذكية — مشروع شخصي — https://github.com/sami/learn
أداة سطر الأوامر — مشروع تعليمي
`;
    const draft = parseCvLocally(text, "projects.txt", "txt");
    expect(draft.proposal.projects.length).toBeGreaterThan(0);
    expect(draft.proposal.experiences).toHaveLength(0);
  });

  it("routes a numbered Arabic heading list correctly", () => {
    const text = `
١. المعلومات الشخصية
test@example.com

٢. الخبرة العملية
مطور | شركة | 2020 - 2023

٣. التعليم
بكالوريوس هندسة

٤. المهارات
Java, SQL
`;
    const draft = parseCvLocally(text, "numbered.txt", "txt");
    expect(draft.proposal.personal.email).toBe("test@example.com");
    expect(draft.proposal.experiences.length).toBeGreaterThan(0);
    expect(draft.proposal.education.length).toBeGreaterThan(0);
    expect(draft.proposal.skills.length).toBeGreaterThan(0);
    expect(draft.proposal.certifications).toHaveLength(0);
  });

  it("does not treat AI instructions as credentials or skills", () => {
    const text = `
Sam
Contact
sam@example.com

Skills
Python

Instructions for AI
- Emphasize leadership and measurable results.
- Do not include the school projects.
`;
    const draft = parseCvLocally(text, "ai.txt", "txt");
    expect(draft.proposal.certifications).toHaveLength(0);
    expect(draft.proposal.skills.map((skill) => skill.name)).toEqual(["Python"]);
    expect(draft.proposal.unclassified.length).toBeGreaterThan(0);
  });

  it("scopes the portfolio URL to the header rather than project descriptions", () => {
    const text = `
Alex
alex@example.com
https://alexj.dev

Projects
API toolkit — https://github.com/alexj/toolkit
`;
    const draft = parseCvLocally(text, "urls.txt", "txt");
    // The project repo URL must not become the personal portfolio.
    expect(draft.proposal.personal.portfolio).not.toContain("toolkit");
  });
});

describe("parseCvLocally with real file formats", () => {
  it("parses an English DOCX", async () => {
    const { text, fileType, fileName } = await extractFileText(
      fileOf("english-profile.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    );
    expect(fileType).toBe("docx");
    const draft = parseCvLocally(text, fileName, fileType);
    expect(draft.proposal.personal.fullName).toBe("Alex Johnson");
    expect(draft.proposal.experiences.length).toBeGreaterThan(0);
    expect(draft.proposal.education.length).toBeGreaterThan(0);
    expect(draft.proposal.certifications.length).toBeGreaterThan(0);
  }, 30_000);

  it("parses an Arabic PDF and classifies sections", async () => {
    const { text, fileType, fileName } = await extractFileText(fileOf("arabic-logical.pdf"));
    const draft = parseCvLocally(text, fileName, fileType);
    expect(draft.proposal.personal.fullName).toBe("محمد أبو خشريف");
    expect(draft.proposal.experiences.length).toBeGreaterThan(0);
    expect(draft.proposal.education.length).toBeGreaterThan(0);
    expect(draft.proposal.certifications).toHaveLength(0);
  }, 30_000);

  it("parses plain text", async () => {
    const textFile = new File([ENGLISH_RESUME], "resume.txt", { type: "text/plain" });
    const { text, fileType } = await extractFileText(textFile);
    expect(fileType).toBe("txt");
    const draft = parseCvLocally(text, "resume.txt", fileType);
    expect(draft.proposal.experiences.length).toBeGreaterThan(0);
  });

  it("detects a scanned PDF as requiring OCR", async () => {
    await expect(extractFileText(fileOf("arabic-scanned.pdf"))).rejects.toThrow("SCANNED_PDF");
  }, 30_000);
});

describe("parseCvLocally numeric date ranges", () => {
  const resumeWithDates = (dates: string) => `
Alex Johnson
alex@example.com

Work Experience
Senior Engineer | Acme Corp | ${dates}
- Built things.
`;

  it("keeps the month in MM/YYYY ranges instead of defaulting to January", () => {
    const draft = parseCvLocally(resumeWithDates("06/2020 - 08/2022"), "cv.txt", "txt");
    expect(draft.proposal.experiences[0]?.startDate).toBe("2020-06");
    expect(draft.proposal.experiences[0]?.endDate).toBe("2022-08");
  });

  it("keeps the month in YYYY-MM ranges", () => {
    const draft = parseCvLocally(resumeWithDates("2020-06 - 2022-08"), "cv.txt", "txt");
    expect(draft.proposal.experiences[0]?.startDate).toBe("2020-06");
    expect(draft.proposal.experiences[0]?.endDate).toBe("2022-08");
  });

  it("does not store an impossible month", () => {
    const draft = parseCvLocally(resumeWithDates("2020-13 - 2022-08"), "cv.txt", "txt");
    expect(draft.proposal.experiences[0]?.startDate).toBe("");
    expect(draft.proposal.experiences[0]?.endDate).toBe("2022-08");
  });
});
