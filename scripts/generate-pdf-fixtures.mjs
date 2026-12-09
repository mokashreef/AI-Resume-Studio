import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

/**
 * Regenerates the PDF fixtures used by src/lib/import/extract.test.ts.
 *
 * These are real PDFs produced by Chrome's print pipeline using fonts that
 * shape Arabic through two different encodings:
 *
 *  - Amiri with `rlig 0` + `font-kerning: none` -> Unicode base letters in
 *    logical order (the encoding used by Word/Acrobat/LaTeX exports).
 *  - Tahoma/Arial -> Arabic presentation forms in visual order (the encoding
 *    used by many system-font and PDF-printer exports).
 *
 * Requires Google Chrome and Windows system fonts (Tahoma, Arial). The output
 * PDFs are committed, so this script is only needed when fixtures change.
 *
 * Usage: node scripts/generate-pdf-fixtures.mjs
 */

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];

const chrome = CHROME_CANDIDATES.find((candidate) => candidate && fs.existsSync(candidate));
if (!chrome) {
  console.error("Chrome not found. Set CHROME_PATH to generate the PDF fixtures.");
  process.exit(1);
}

const root = process.cwd();
const outDir = path.join(root, "src", "lib", "import", "__fixtures__");
const workDir = path.join(process.env.TEMP || ".", "ars-pdf-fixtures");
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(workDir, { recursive: true });

const fontUrl = (file) =>
  "file:///" +
  path
    .join(root, "src", "assets", "fonts", file)
    .replace(/\\/g, "/")
    .replace(/ /g, "%20")
    .replace(/\u060c/g, "%D8%8C");

const toFileUrl = (filePath) => "file:///" + filePath.replace(/\\/g, "/").replace(/ /g, "%20");

const page = ({ dir, lang, css, body }) => `<!DOCTYPE html>
<html dir="${dir}" lang="${lang}">
<head><meta charset="utf-8" /><style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 44px 56px; font-size: 12pt; line-height: 1.75; color: #111; }
  h1 { font-size: 21pt; margin: 0 0 2px; }
  h2 { font-size: 13.5pt; margin: 16px 0 5px; border-bottom: 1px solid #aaa; padding-bottom: 2px; }
  .title { font-size: 13pt; color: #333; margin: 0 0 8px; }
  .contact { font-size: 10.5pt; color: #222; margin: 0 0 12px; }
  .row { display: flex; justify-content: space-between; gap: 14px; }
  .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }
  ul { margin: 3px 0; padding-inline-start: 22px; }
  .pagebreak { break-after: page; page-break-after: always; }
  ${css}
</style></head>
<body>${body}</body></html>`;

const amiriCss = `
  @font-face { font-family: "Ar"; src: url("${fontUrl("Amiri-Regular.ttf")}") format("truetype"); }
  @font-face { font-family: "Ar"; font-weight: 700; src: url("${fontUrl("Amiri-Bold.ttf")}") format("truetype"); }
  /* Chrome writes unmapped lam-alef ligatures as NUL and phantom spaces around
     contextual alternates for this font; disabling both keeps the text layer
     clean while still shaping with Amiri. */
  body { font-family: "Ar", sans-serif; font-kerning: none; font-feature-settings: "rlig" 0; }
`;

const systemArabicCss = `
  body { font-family: Tahoma, "Segoe UI", sans-serif; }
`;

const englishCss = `
  body { font-family: Arial, sans-serif; }
`;

const writeHtml = (name, html) => {
  const file = path.join(workDir, name);
  fs.writeFileSync(file, html);
  return file;
};

const printPdf = (htmlFile, pdfName) => {
  const pdfPath = path.join(workDir, pdfName);
  execFileSync(
    chrome,
    ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", `--print-to-pdf=${pdfPath}`, toFileUrl(htmlFile)],
    { stdio: "ignore" },
  );
  return pdfPath;
};

const screenshot = (htmlFile, pngName, width = 794, height = 1123) => {
  const pngPath = path.join(workDir, pngName);
  execFileSync(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      `--window-size=${width},${height}`,
      `--screenshot=${pngPath}`,
      toFileUrl(htmlFile),
    ],
    { stdio: "ignore" },
  );
  return pngPath;
};

const publish = (generatedPath, fileName) => {
  fs.copyFileSync(generatedPath, path.join(outDir, fileName));
  console.log(`${fileName}: ${fs.statSync(generatedPath).size} bytes`);
};

const arabicBody = `
  <h1>محمد أبو خشريف</h1>
  <div class="title">مهندس برمجيات أول</div>
  <div class="contact">
    البريد الإلكتروني: <span class="ltr">mohammad.abu@example.com</span> &nbsp;·&nbsp;
    الهاتف: <span class="ltr">+962 79 123 4567</span> &nbsp;·&nbsp;
    عمّان، الأردن
  </div>

  <h2>نبذة مهنية</h2>
  <p>مهندس برمجيات بخبرة تزيد عن ست سنوات في تطوير تطبيقات الويب والخدمات السحابية، مع التركيز على الأداء وقابلية التوسع.</p>

  <h2>الخبرة العملية</h2>
  <div class="row">
    <strong>مهندس برمجيات أول — شركة الحلول الذكية</strong>
    <span class="ltr">2019 - 2024</span>
  </div>
  <ul>
    <li>قيادة فريق من خمسة مطورين لبناء منصة تجارة إلكترونية تخدم أكثر من مليون مستخدم.</li>
    <li>تحسين زمن استجابة واجهات البرمجة بنسبة أربعين بالمئة.</li>
    <li>تطوير خدمات مصغرة باستخدام <span class="ltr">Node.js</span> و<span class="ltr">Docker</span>.</li>
  </ul>

  <h2>التعليم</h2>
  <p>بكالوريوس علوم الحاسوب — الجامعة الأردنية، <span class="ltr">2017</span></p>

  <h2>المهارات</h2>
  <p><span class="ltr">JavaScript، TypeScript، React، Node.js، SQL</span></p>

  <h2>اللغات</h2>
  <p>العربية (اللغة الأم)، الإنجليزية (متقدم)</p>
`;

const visualArabicBody = `
  <h1>ليلى حسن</h1>
  <div class="title">مصممة تجربة مستخدم أولى</div>
  <div class="contact">
    البريد الإلكتروني: <span class="ltr">layla.hassan@example.com</span> &nbsp;·&nbsp;
    الهاتف: <span class="ltr">+962 79 555 0142</span> &nbsp;·&nbsp;
    عمّان، الأردن
  </div>

  <h2>نبذة مهنية</h2>
  <p>مصممة تجربة مستخدم بخبرة تزيد عن سبع سنوات في تصميم منتجات رقمية سهلة الاستخدام، مع تركيز على إمكانية الوصول والبحث المستند إلى المستخدم.</p>

  <h2>الخبرة العملية</h2>
  <div class="row">
    <strong>مصممة تجربة مستخدم أولى — شركة النور للتصميم</strong>
    <span class="ltr">2020 - 2024</span>
  </div>
  <ul>
    <li>قيادة تصميم منصة تعليمية يستخدمها أكثر من مئة ألف طالب.</li>
    <li>إجراء أبحاث المستخدمين واختبارات قابلية الاستخدام بانتظام.</li>
  </ul>

  <h2>التعليم</h2>
  <p>بكالوريوس تصميم الجرافيك — جامعة اليرموك، <span class="ltr">2017</span></p>

  <h2>المهارات</h2>
  <p><span class="ltr">Figma، Adobe XD، HTML، CSS، JavaScript</span></p>

  <h2>اللغات</h2>
  <p>العربية (اللغة الأم)، الإنجليزية (متقدم)</p>
`;

const mixedBody = `
  <h1>نور الدين العلي</h1>
  <div class="title">مهندس بيانات</div>
  <div class="contact">
    البريد الإلكتروني: <span class="ltr">noor.ali@example.com</span> &nbsp;·&nbsp;
    الهاتف: <span class="ltr">+971 50 555 0188</span> &nbsp;·&nbsp;
    دبي، الإمارات
  </div>

  <h2>نبذة مهنية</h2>
  <p>مهندس بيانات متخصص في بناء خطوط البيانات السحابية وتكامل الأنظمة.</p>

  <h2>الخبرة العملية</h2>
  <div class="row">
    <strong>مهندس بيانات — شركة البيانات الذكية</strong>
    <span class="ltr">2019 - 2024</span>
  </div>
  <ul>
    <li>خبرة في بناء خطوط بيانات باستخدام <span class="ltr">Python</span> و<span class="ltr">Apache Spark</span>.</li>
    <li>تطوير لوحات معلومات باستخدام <span class="ltr">Tableau</span> و<span class="ltr">Power BI</span>.</li>
  </ul>

  <h2>التعليم</h2>
  <p>بكالوريوس هندسة الحاسوب — الجامعة الأمريكية، <span class="ltr">2019</span></p>

  <h2>المهارات</h2>
  <p><span class="ltr">Python، SQL، Spark، Airflow، Docker</span></p>

  <h2>اللغات</h2>
  <p>العربية والإنجليزية</p>
`;

const englishBody = `
  <h1>Daniel Carter</h1>
  <div class="title">Senior Data Analyst</div>
  <div class="contact">
    daniel.carter@example.com &nbsp;·&nbsp; +1 415 555 0134 &nbsp;·&nbsp; San Francisco, CA
  </div>

  <h2>Professional Summary</h2>
  <p>Data analyst with over seven years of experience building reliable reporting pipelines and turning complex datasets into clear business decisions.</p>

  <h2>Experience</h2>
  <div class="row">
    <strong>Senior Data Analyst — Northwind Analytics</strong>
    <span>2020 - 2024</span>
  </div>
  <ul>
    <li>Designed automated dashboards used by more than forty stakeholders each week.</li>
    <li>Reduced reporting latency from hours to minutes.</li>
  </ul>

  <h2>Education</h2>
  <p>BSc Statistics — University of Manchester, 2016</p>

  <h2>Skills</h2>
  <p>Python, SQL, Tableau, Machine Learning</p>

  <h2>Languages</h2>
  <p>English (native), Spanish (intermediate)</p>
`;

const multipageBody = `
  <h1>سارة الخطيب</h1>
  <div class="title">الصفحة الأولى</div>
  <p>هذه صفحة أولى تحتوي على ملخص مهني قصير للاختبار.</p>
  <p>الخبرة في تصميم المنتجات الرقمية وتجربة المستخدم.</p>
  <div class="pagebreak"></div>
  <h1>الصفحة الثانية</h1>
  <p>هذه صفحة ثانية تحتوي على معلومات إضافية للاختبار.</p>
  <p>التعليم والمهارات واللغات.</p>
`;

const fixtures = [
  {
    name: "arabic-logical.pdf",
    html: page({ dir: "rtl", lang: "ar", css: amiriCss, body: arabicBody }),
  },
  {
    name: "arabic-visual.pdf",
    html: page({ dir: "rtl", lang: "ar", css: systemArabicCss, body: visualArabicBody }),
  },
  {
    name: "mixed-text.pdf",
    html: page({ dir: "rtl", lang: "ar", css: systemArabicCss, body: mixedBody }),
  },
  {
    name: "english-text.pdf",
    html: page({ dir: "ltr", lang: "en", css: englishCss, body: englishBody }),
  },
  {
    name: "arabic-multipage.pdf",
    html: page({ dir: "rtl", lang: "ar", css: amiriCss, body: multipageBody }),
  },
];

for (const fixture of fixtures) {
  const htmlFile = writeHtml(fixture.name.replace(/\.pdf$/, ".html"), fixture.html);
  publish(printPdf(htmlFile, fixture.name), fixture.name);
}

// Image-only PDF: render the Arabic page to a bitmap and embed the bitmap.
const scanSource = writeHtml("arabic-scanned.html", page({ dir: "rtl", lang: "ar", css: systemArabicCss, body: visualArabicBody }));
const scanPng = screenshot(scanSource, "arabic-scanned.png");
const scannedHtml = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>
  @page { size: A4; margin: 0; }
  html, body { margin: 0; padding: 0; }
  img { display: block; width: 100%; height: auto; }
</style></head><body><img src="${toFileUrl(scanPng)}" alt="" /></body></html>`;
publish(printPdf(writeHtml("arabic-scanned-image.html", scannedHtml), "arabic-scanned.pdf"), "arabic-scanned.pdf");
