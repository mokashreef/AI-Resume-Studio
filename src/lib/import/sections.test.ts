import { describe, expect, it } from "vitest";
import {
  detectSectionHeading,
  isInstructionOrPrompt,
  looksLikeCertification,
  normalizeForMatch,
} from "@/lib/import/sections";

describe("normalizeForMatch", () => {
  it("folds letter variants, diacritics and numerals without touching meaning", () => {
    expect(normalizeForMatch("الخبرةُ العملية")).toBe("الخبره العمليه");
    expect(normalizeForMatch("أحمد إبراهيم")).toBe("احمد ابراهيم");
    expect(normalizeForMatch("مهارات")).toBe("مهارات");
    expect(normalizeForMatch("٣. التعليم")).toBe("التعليم");
    expect(normalizeForMatch("1. Technical Skills")).toBe("technical skills");
  });
});

describe("detectSectionHeading", () => {
  const cases: Array<[string, string]> = [
    ["المعلومات الشخصية", "personal"],
    ["المعلومات الشخصية والتواصل", "personal"],
    ["بيانات الاتصال", "personal"],
    ["الملخص المهني", "summary"],
    ["نبذة مهنية", "summary"],
    ["الخبرات", "experience"],
    ["الخبرة المهنية", "experience"],
    ["الخبرة العملية", "experience"],
    ["التعليم", "education"],
    ["المؤهلات التعليمية", "education"],
    ["المؤهلات الأكاديمية", "education"],
    ["المهارات", "skills"],
    ["المهارات التقنية", "skills"],
    ["المهارات الشخصية", "skills"],
    ["المشاريع", "projects"],
    ["المشاريع البرمجية", "projects"],
    ["الشهادات", "certifications"],
    ["الدورات التدريبية", "certifications"],
    ["اللغات", "languages"],
    ["الاهتمامات المهنية", "interests"],
    ["التعلم الذاتي", "development"],
    ["التطوير المهني", "development"],
    ["Personal Information", "personal"],
    ["Contact Information", "personal"],
    ["Professional Summary", "summary"],
    ["Summary", "summary"],
    ["Work Experience", "experience"],
    ["Professional Experience", "experience"],
    ["Employment History", "experience"],
    ["Education", "education"],
    ["Academic Background", "education"],
    ["Technical Skills", "skills"],
    ["Skills", "skills"],
    ["Soft Skills", "skills"],
    ["Projects", "projects"],
    ["Personal Projects", "projects"],
    ["Certifications", "certifications"],
    ["Certificates", "certifications"],
    ["Courses", "certifications"],
    ["Languages", "languages"],
    ["Professional Interests", "interests"],
    ["Professional Development", "development"],
    ["Self-Learning", "development"],
    ["Information to Complete Later", "missing"],
    ["Instructions", "aiInstructions"],
  ];

  it.each(cases)("recognizes %j as %s", (heading, expected) => {
    expect(detectSectionHeading(heading)?.key).toBe(expected);
  });

  it("handles numbering, punctuation and whitespace", () => {
    expect(detectSectionHeading("1. الخبرة العملية:")?.key).toBe("experience");
    expect(detectSectionHeading("  (الشهادات)  ")?.key).toBe("certifications");
    expect(detectSectionHeading("3) التعليم")?.key).toBe("education");
    expect(detectSectionHeading("Technical Skills:")?.key).toBe("skills");
  });

  it("does not treat body sentences as headings", () => {
    expect(detectSectionHeading("قاد فريقًا من خمسة مطورين لبناء منصة تجارة إلكترونية")).toBeNull();
    expect(detectSectionHeading("https://github.com/mokashreef")).toBeNull();
    expect(detectSectionHeading("قاد فريق 2019 - 2024")).toBeNull();
    expect(detectSectionHeading("ما هي الخبرات التي تمتلكها؟")).toBeNull();
  });
});

describe("isInstructionOrPrompt", () => {
  it("flags prompts, reminders and missing-information requests", () => {
    expect(isInstructionOrPrompt("أضف سنة بداية العمل بالبرمجة")).toBe(true);
    expect(isInstructionOrPrompt("أسماء الشركات التي عملت معها")).toBe(true);
    expect(isInstructionOrPrompt("تواريخ تقريبية للمشاريع:")).toBe(true);
    expect(isInstructionOrPrompt("Information to be completed later")).toBe(true);
    expect(isInstructionOrPrompt("Add the year I started programming")).toBe(true);
  });

  it("does not flag real content", () => {
    expect(isInstructionOrPrompt("AWS Certified Developer - Associate")).toBe(false);
    expect(isInstructionOrPrompt("بكالوريوس علوم الحاسوب")).toBe(false);
    expect(isInstructionOrPrompt("مهندس برمجيات | شركة الحلول الذكية")).toBe(false);
  });
});

describe("looksLikeCertification", () => {
  it("accepts real credentials and courses", () => {
    expect(looksLikeCertification("AWS Certified Developer - Associate, 2022")).toBe(true);
    expect(looksLikeCertification("شهادة معتمدة في إدارة المشاريع — 2021")).toBe(true);
    expect(looksLikeCertification("دورة تطوير الويب - Coursera")).toBe(true);
  });

  it("rejects prompts and stray data", () => {
    expect(looksLikeCertification("أضف سنة بداية العمل بالبرمجة")).toBe(false);
    expect(looksLikeCertification("أسماء الشركات التي عملت معها")).toBe(false);
    expect(looksLikeCertification("تواريخ تقريبية للمشاريع")).toBe(false);
    expect(looksLikeCertification("تفاصيل إضافية عن مشاريع العملاء")).toBe(false);
    expect(looksLikeCertification("معلومات يجب إكمالها لاحقًا")).toBe(false);
  });
});
