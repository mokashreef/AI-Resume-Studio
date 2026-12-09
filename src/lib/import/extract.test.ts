import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// The default pdf.js build expects a browser (DOMMatrix); the legacy build runs
// in Node, which lets these tests use real PDF files end to end.
vi.mock("pdfjs-dist", async () => await import("pdfjs-dist/legacy/build/pdf.mjs"));

import { extractFileText } from "@/lib/import/extract";
import { buildPageText, type PdfTextItem } from "@/lib/import/pdfText";
import { parseCvLocally } from "@/lib/import/parseText";

function fixture(name: string, type = "application/pdf"): File {
  const bytes = readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url));
  return new File([bytes], name, { type });
}

/** Builds a pdf.js text item positioned at x/y with the given advance width. */
function item(str: string, x: number, y = 700, width = 10, height = 10): PdfTextItem {
  return { str, transform: [1, 0, 0, 1, x, y], width, height };
}

describe("buildPageText", () => {
  it("orders RTL runs right to left", () => {
    const text = buildPageText([item("ت", 80), item("ب", 100), item("ا", 90)]);
    expect(text).toBe("بات");
  });

  it("orders LTR runs left to right", () => {
    const text = buildPageText([item("World", 130), item("Hello", 100)]);
    expect(text).toBe("Hello World");
  });

  it("converts visual-order presentation forms to logical Arabic letters", () => {
    // "ﺔﻴﻠﻤﻌﻟا" is "العملية" stored as shaped glyphs in display order.
    const text = buildPageText([item("\uFE94\uFEF4\uFEE0\uFEE4\uFECC\uFEDF\u0627", 100)]);
    expect(text).toBe("العملية");
  });

  it("strips NUL and control placeholders and collapses spaces", () => {
    const text = buildPageText([item("الخ\u0000\u0000برة  العملية\u200f", 100)]);
    expect(text).toBe("الخبرة العملية");
    expect(text).not.toMatch(/[\u0000\u200f]/);
  });

  it("keeps logical-order Arabic as-is", () => {
    const text = buildPageText([item("الخبرة العملية", 100)]);
    expect(text).toBe("الخبرة العملية");
  });

  it("unmirrors brackets that were flipped for RTL display", () => {
    const text = buildPageText([item("العربية )اللغة الأم(", 100, 700, 60)]);
    expect(text).toBe("العربية (اللغة الأم)");
  });

  it("leaves correctly ordered brackets alone", () => {
    expect(buildPageText([item("العربية (اللغة الأم)", 100, 700, 60)])).toBe(
      "العربية (اللغة الأم)",
    );
  });

  it("does not mirror brackets inside Latin text", () => {
    expect(buildPageText([item("open(a)", 100)])).toBe("open(a)");
  });

  it("re-attaches a detached combining mark to its base letter", () => {
    const text = buildPageText([
      item("ّ", 197.3, 700, 0),
      item("م", 197.5, 700, 5.6),
      item("ع", 203, 700, 7.1),
      item("ان، الأردن", 153.6, 700, 43.7),
    ]);
    expect(text).toBe("عمّان، الأردن");
  });

  it("inserts a space only when the visual gap is wide enough", () => {
    expect(buildPageText([item("مرحبا", 100, 700, 30), item("بالعالم", 50, 700, 40)])).toBe(
      "مرحبا بالعالم",
    );
    expect(buildPageText([item("مرحبا", 100, 700, 30), item("بالعالم", 70, 700, 40)])).toBe(
      "مرحبابالعالم",
    );
  });

  it("groups runs into lines by vertical position", () => {
    const text = buildPageText([item("السطر الأول", 100, 700), item("السطر الثاني", 100, 680)]);
    expect(text).toBe("السطر الأول\nالسطر الثاني");
  });
});

describe("extractFileText with PDF fixtures", () => {
  const FIXTURE_TIMEOUT = 30_000;

  it("extracts logical-order Arabic text without corrupting words", async () => {
    const { text, fileType } = await extractFileText(fixture("arabic-logical.pdf"));
    expect(fileType).toBe("pdf");
    expect(text).toContain("محمد أبو خشريف");
    expect(text).toContain("مهندس برمجيات أول");
    expect(text).toContain("البريد الإلكتروني: mohammad.abu@example.com");
    expect(text).toContain("الهاتف: +962 79 123 4567");
    expect(text).toContain("عمّان، الأردن");
    expect(text).toContain(
      "مهندس برمجيات بخبرة تزيد عن ست سنوات في تطوير تطبيقات الويب والخدمات السحابية",
    );
    expect(text).toContain("قيادة فريق من خمسة مطورين لبناء منصة تجارة إلكترونية");
    expect(text).toContain("مهندس برمجيات أول — شركة الحلول الذكية 2019 - 2024");
    expect(text).toContain("بكالوريوس علوم الحاسوب — الجامعة الأردنية، 2017");
    expect(text).toContain("العربية (اللغة الأم)، الإنجليزية (متقدم)");
    expect(text).not.toMatch(/[\u0000\u200b-\u200f\u202a-\u202e\ufeff]/);
    expect(text).not.toMatch(/ {2,}/);
    expect(text.indexOf("الخبرة العملية")).toBeLessThan(text.indexOf("التعليم"));
    expect(text.indexOf("التعليم")).toBeLessThan(text.indexOf("المهارات"));
  }, FIXTURE_TIMEOUT);

  it("extracts presentation-form Arabic and restores word order", async () => {
    const { text } = await extractFileText(fixture("arabic-visual.pdf"));
    expect(text).toContain("ليلى حسن");
    expect(text).toContain("مصممة تجربة مستخدم أولى");
    expect(text).toContain("البريد الإلكتروني: layla.hassan@example.com");
    expect(text).toContain(
      "مصممة تجربة مستخدم بخبرة تزيد عن سبع سنوات في تصميم منتجات رقمية سهلة الاستخدام",
    );
    expect(text).toContain("إجراء أبحاث المستخدمين واختبارات قابلية الاستخدام بانتظام.");
    expect(text).toContain("العربية (اللغة الأم)، الإنجليزية (متقدم)");
    expect(text).toContain("Figma، Adobe XD، HTML، CSS، JavaScript");
    // Presentation forms and Persian/Urdu letter variants must be normalized.
    expect(text).not.toMatch(/[\ufb50-\ufdff\ufe70-\ufefc]/);
    expect(text).not.toMatch(/[\u06a9\u06be\u06cc]/);
  }, FIXTURE_TIMEOUT);

  it("keeps mixed Arabic and Latin runs readable", async () => {
    const { text } = await extractFileText(fixture("mixed-text.pdf"));
    expect(text).toContain("نور الدين العلي");
    expect(text).toContain("خبرة في بناء خطوط بيانات باستخدام Python وApache Spark.");
    expect(text).toContain("تطوير لوحات معلومات باستخدام Tableau وPower BI.");
    expect(text).toContain("البريد الإلكتروني: noor.ali@example.com");
    expect(text).toContain("+971 50 555 0188");
    expect(text).toContain("مهندس بيانات — شركة البيانات الذكية 2019 - 2024");
    expect(text).toContain("بكالوريوس هندسة الحاسوب — الجامعة الأمريكية، 2019");
  }, FIXTURE_TIMEOUT);

  it("extracts English resumes with the original line order", async () => {
    const { text } = await extractFileText(fixture("english-text.pdf"));
    expect(text).toContain("Daniel Carter");
    expect(text).toContain("daniel.carter@example.com · +1 415 555 0134 · San Francisco, CA");
    expect(text).toContain("Senior Data Analyst — Northwind Analytics 2020 - 2024");
    expect(text).toContain(
      "Designed automated dashboards used by more than forty stakeholders each week.",
    );
    expect(text).toContain("BSc Statistics — University of Manchester, 2016");
    expect(text.indexOf("Professional Summary")).toBeLessThan(text.indexOf("Experience"));
    expect(text.indexOf("Experience")).toBeLessThan(text.indexOf("Education"));
  }, FIXTURE_TIMEOUT);

  it("keeps pages separate and in order", async () => {
    const { text } = await extractFileText(fixture("arabic-multipage.pdf"));
    expect(text).toContain("الصفحة الأولى");
    expect(text).toContain("الصفحة الثانية");
    expect(text).toContain("هذه صفحة ثانية تحتوي على معلومات إضافية للاختبار.");
    expect(text.indexOf("الصفحة الأولى")).toBeLessThan(text.indexOf("الصفحة الثانية"));
    expect(text).toContain("\n\n");
  }, FIXTURE_TIMEOUT);

  it("reports scans without selectable text instead of returning garbage", async () => {
    await expect(extractFileText(fixture("arabic-scanned.pdf"))).rejects.toThrow("SCANNED_PDF");
  }, FIXTURE_TIMEOUT);

  it("reports empty files", async () => {
    const empty = new File([""], "empty.txt", { type: "text/plain" });
    await expect(extractFileText(empty)).rejects.toThrow("EMPTY_DOCUMENT");
  });

  it("feeds extracted Arabic text into the local CV parser", async () => {
    const { text, fileType, fileName } = await extractFileText(fixture("arabic-logical.pdf"));
    const draft = parseCvLocally(text, fileName, fileType);
    expect(draft.proposal.personal.fullName).toBe("محمد أبو خشريف");
    expect(draft.proposal.experiences.length).toBeGreaterThan(0);
    expect(draft.proposal.education.length).toBeGreaterThan(0);
  }, FIXTURE_TIMEOUT);
});
