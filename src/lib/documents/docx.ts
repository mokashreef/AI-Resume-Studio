import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Packer,
  PageNumber,
  Paragraph,
  TabStopType,
  TextRun,
} from "docx";
import type { CoverLetter } from "@/types/application";
import type { ResumeBasics, ResumeDocument, ResumeSection, ResumeStyle } from "@/types/resume";
import type { ResumeLanguage } from "@/types/resume";

/** Word export is intentionally single-column: it stays fully editable and ATS-safe. */
const MM_TO_TWIP = 56.6929;
const A4_WIDTH_MM = 210;

function fontFor(style: ResumeStyle, language: ResumeLanguage): string {
  if (language === "ar") return "Arial";
  if (style.fontFamily === "serif") return "Georgia";
  if (style.fontFamily === "mono") return "Consolas";
  return "Calibri";
}

function hex(color: string): string {
  return (color || "1d5c4a").replace("#", "").toUpperCase();
}

function month(value: string, language: ResumeLanguage): string {
  if (!value) return "";
  const match = /^(\d{4})-(\d{2})/.exec(value);
  if (!match) return value;
  const monthNumber = Number(match[2]);
  // Date.UTC silently rolls 2026-13 into Jan 2027 and 2026-00 into Dec
  // 2025; an exported resume must show the stored value, not invent a
  // different month (same guard as formatMonth in lib/utils).
  if (monthNumber < 1 || monthNumber > 12) return value;
  const date = new Date(Date.UTC(Number(match[1]), monthNumber - 1, 1));
  return new Intl.DateTimeFormat(language === "ar" ? "ar-u-nu-latn" : "en", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function dateRange(start: string, end: string, current: boolean, language: ResumeLanguage): string {
  const from = month(start, language);
  const to = current ? (language === "ar" ? "حتى الآن" : "Present") : month(end, language);
  if (!from) return to;
  if (!to) return from;
  return `${from} — ${to}`;
}

class Builder {
  readonly font: string;
  readonly size: number;
  readonly accent: string;
  readonly rtl: boolean;
  readonly spacing: number;

  constructor(readonly style: ResumeStyle, readonly language: ResumeLanguage, readonly basics: ResumeBasics) {
    this.font = fontFor(style, language);
    this.size = style.fontSize;
    this.accent = hex(style.accentColor);
    this.rtl = language === "ar";
    this.spacing = Math.round(240 * style.lineHeight);
  }

  run(text: string, options: { bold?: boolean; size?: number; color?: string; italics?: boolean; underline?: boolean } = {}): TextRun {
    return new TextRun({
      text,
      font: this.font,
      size: Math.round((options.size ?? this.size) * 2),
      bold: options.bold,
      italics: options.italics,
      underline: options.underline ? {} : undefined,
      color: options.color ?? hex(this.style.textColor),
      rightToLeft: this.rtl,
    });
  }

  paragraph(
    children: TextRun[],
    options: {
      align?: "left" | "right" | "center";
      before?: number;
      after?: number;
      keepNext?: boolean;
      borderBottom?: boolean;
      borderLeft?: boolean;
    } = {},
  ): Paragraph {
    const align =
      options.align === "center"
        ? AlignmentType.CENTER
        : options.align === "right"
          ? AlignmentType.RIGHT
          : AlignmentType.LEFT;
    return new Paragraph({
      children,
      alignment: align,
      bidirectional: this.rtl,
      spacing: { before: options.before ?? 0, after: options.after ?? 0, line: this.spacing },
      keepNext: options.keepNext,
      border: options.borderBottom
        ? { bottom: { style: BorderStyle.SINGLE, size: 6, color: this.accent, space: 2 } }
        : options.borderLeft
          ? { left: { style: BorderStyle.SINGLE, size: 18, color: this.accent, space: 6 } }
          : undefined,
    });
  }

  heading(title: string): Paragraph[] {
    const label = this.style.headingCase === "upper" ? title.toUpperCase() : title;
    const style = this.style.headingStyle;
    return [
      this.paragraph([this.run(label, { bold: true, size: this.size + 1.6, color: this.accent })], {
        before: Math.round(this.style.sectionGap * 18),
        after: 70,
        keepNext: true,
        borderBottom: style === "underline",
        borderLeft: style === "accent-bar" || style === "boxed",
      }),
    ];
  }

  bullet(text: string): Paragraph {
    return new Paragraph({
      children: [this.run(text)],
      bullet: { level: 0 },
      bidirectional: this.rtl,
      spacing: { after: 30, line: this.spacing },
      indent: { left: this.rtl ? 0 : 260, right: this.rtl ? 260 : 0, hanging: 160 },
    });
  }

  rangeParagraph(left: TextRun[], right: string, options: { keepNext?: boolean } = {}): Paragraph {
    const contentWidth = Math.round((A4_WIDTH_MM - this.style.pageMargin * 2) * MM_TO_TWIP);
    return new Paragraph({
      children: [...left, this.run(`\t${right}`, { size: this.size - 1.2, color: "5F6763" })],
      bidirectional: this.rtl,
      spacing: { after: 20, line: this.spacing },
      tabStops: [{ type: TabStopType.RIGHT, position: contentWidth }],
      keepNext: options.keepNext,
    });
  }

  contactLine(): Paragraph {
    const items = [this.basics.email, this.basics.phone, this.basics.location, ...this.basics.links.map((link) => link.url)]
      .filter(Boolean)
      .join("  •  ");
    const align = this.style.templateId === "classic-corporate" || this.style.templateId === "executive" || this.style.templateId === "academic" ? "center" : this.rtl ? "right" : "left";
    return this.paragraph([this.run(items, { size: this.size - 1, color: "5F6763" })], { align, after: 180 });
  }

  header(): Paragraph[] {
    const centered = this.style.templateId === "classic-corporate" || this.style.templateId === "executive" || this.style.templateId === "academic";
    const align = centered ? "center" : this.rtl ? "right" : "left";
    const paragraphs: Paragraph[] = [
      this.paragraph([this.run(this.basics.fullName, { bold: true, size: this.size * 2.4, color: this.rtl ? "1B1F1D" : hex(this.style.textColor) })], {
        align,
        after: 30,
      }),
    ];
    if (this.basics.title) {
      paragraphs.push(
        this.paragraph([this.run(this.basics.title, { size: this.size + 1, color: this.accent })], { align, after: 60 }),
      );
    }
    paragraphs.push(this.contactLine());
    return paragraphs;
  }

  async build(document: ResumeDocument): Promise<Blob> {
    const children: Paragraph[] = [...this.header()];
    for (const section of document.sections) {
      if (!section.visible) continue;
      children.push(...this.section(section));
    }

    const doc = new Document({
      title: document.meta.targetRole || this.basics.fullName,
      creator: this.basics.fullName,
      description: "Created with AI Resume Studio",
      styles: {
        default: {
          document: {
            run: { font: this.font, size: Math.round(this.size * 2), color: hex(this.style.textColor) },
            paragraph: { spacing: { line: this.spacing } },
          },
        },
      },
      sections: [
        {
          properties: {
            page: {
              size: { width: Math.round(A4_WIDTH_MM * MM_TO_TWIP), height: Math.round(297 * MM_TO_TWIP) },
              margin: {
                top: Math.round(this.style.pageMargin * MM_TO_TWIP),
                bottom: Math.round(this.style.pageMargin * MM_TO_TWIP),
                left: Math.round(this.style.pageMargin * MM_TO_TWIP),
                right: Math.round(this.style.pageMargin * MM_TO_TWIP),
              },
            },
          },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  bidirectional: this.rtl,
                  children: [
                    new TextRun({
                      children: [PageNumber.CURRENT, " / ", PageNumber.TOTAL_PAGES],
                      font: this.font,
                      size: 16,
                      color: "8A918C",
                    }),
                  ],
                }),
              ],
            }),
          },
          children,
        },
      ],
    });
    return Packer.toBlob(doc);
  }

  section(section: ResumeSection): Paragraph[] {
    const paragraphs: Paragraph[] = this.heading(section.title);
    switch (section.type) {
      case "summary":
        if (section.text) paragraphs.push(this.paragraph([this.run(section.text)], { after: 60 }));
        break;
      case "experience":
        section.items.forEach((item) => {
          paragraphs.push(
            this.rangeParagraph([this.run(item.role || item.company, { bold: true, size: this.size + 0.8 })], dateRange(item.startDate, item.endDate, item.current, this.language), { keepNext: true }),
          );
          if (item.company || item.location) {
            paragraphs.push(
              this.paragraph(
                [this.run([item.company, item.location].filter(Boolean).join(" — "), { size: this.size - 0.6, color: this.accent })],
                { after: 40, keepNext: true },
              ),
            );
          }
          item.bullets.forEach((bullet) => paragraphs.push(this.bullet(bullet)));
          if (item.technologies.length) {
            paragraphs.push(
              this.paragraph([this.run(item.technologies.join(" · "), { size: this.size - 1.6, color: "5F6763", italics: true })], { after: 80 }),
            );
          }
        });
        break;
      case "skills":
        section.groups.forEach((group) => {
          paragraphs.push(
            this.paragraph([this.run(`${group.label}: `, { bold: true, color: this.accent }), this.run(group.items.join(" · "))], { after: 50 }),
          );
        });
        break;
      case "education":
        section.items.forEach((item) => {
          paragraphs.push(
            this.rangeParagraph(
              [this.run([item.qualification, item.field].filter(Boolean).join(", ") || item.institution, { bold: true, size: this.size + 0.5 })],
              dateRange(item.startDate, item.endDate, false, this.language),
              { keepNext: true },
            ),
          );
          paragraphs.push(
            this.paragraph([this.run([item.institution, item.location].filter(Boolean).join(" — "), { size: this.size - 0.6, color: this.accent })], { after: item.detail ? 20 : 80 }),
          );
          if (item.detail) paragraphs.push(this.paragraph([this.run(item.detail, { size: this.size - 0.4 })], { after: 80 }));
        });
        break;
      case "projects":
        section.items.forEach((item) => {
          paragraphs.push(
            this.rangeParagraph(
              [this.run(item.name, { bold: true, size: this.size + 0.6 })],
              [item.url, item.repoUrl].filter(Boolean).join("  "),
              { keepNext: true },
            ),
          );
          if (item.role) paragraphs.push(this.paragraph([this.run(item.role, { color: "5F6763", size: this.size - 0.6, italics: true })], { after: 20 }));
          if (item.description) paragraphs.push(this.paragraph([this.run(item.description)], { after: 30 }));
          item.bullets.forEach((bullet) => paragraphs.push(this.bullet(bullet)));
          if (item.technologies.length) {
            paragraphs.push(this.paragraph([this.run(item.technologies.join(" · "), { size: this.size - 1.6, color: "5F6763" })], { after: 80 }));
          }
        });
        break;
      case "certifications":
        section.items.forEach((item) => {
          paragraphs.push(
            this.rangeParagraph(
              [this.run(item.name, { bold: true, size: this.size + 0.2 })],
              item.issuer,
              { keepNext: Boolean(item.url) },
            ),
          );
          if (item.date) paragraphs.push(this.paragraph([this.run(item.date, { size: this.size - 1.2, color: "5F6763" })], { after: 40 }));
        });
        break;
      case "languages":
        paragraphs.push(
          this.paragraph([this.run(section.items.map((item) => `${item.name}${item.level ? ` (${item.level})` : ""}`).join(" · "))], { after: 60 }),
        );
        break;
      case "custom":
        section.content.split(/\n+/).filter(Boolean).forEach((line) => {
          paragraphs.push(this.paragraph([this.run(line)], { after: 40 }));
        });
        break;
      default:
        break;
    }
    return paragraphs;
  }
}

export async function buildResumeDocx(document: ResumeDocument, style: ResumeStyle): Promise<Blob> {
  const builder = new Builder(style, document.meta.language, document.basics);
  return builder.build(document);
}

export async function buildCoverLetterDocx(letter: CoverLetter, basics: ResumeBasics): Promise<Blob> {
  const builder = new Builder(letter.style, letter.language, basics);
  const paragraphs = letter.content.split(/\n\s*\n|\n/).filter((part) => part.trim());
  const body = [
    ...builder.header(),
    builder.paragraph(
      [
        builder.run(
          new Intl.DateTimeFormat(letter.language === "ar" ? "ar-u-nu-latn" : "en", { dateStyle: "long" }).format(new Date()),
          { size: builder.size - 1, color: "5F6763" },
        ),
      ],
      { after: 200 },
    ),
    ...(letter.company ? [builder.paragraph([builder.run(letter.company, { bold: true, size: builder.size + 1 })], { after: 20 })] : []),
    ...(letter.targetRole ? [builder.paragraph([builder.run(letter.targetRole, { color: "5F6763", size: builder.size - 0.6 })], { after: 160 })] : []),
    ...paragraphs.map((paragraph) => builder.paragraph([builder.run(paragraph, { size: builder.size + 0.8 })], { after: 120 })),
  ];

  const doc = new Document({
    title: letter.title,
    creator: basics.fullName,
    sections: [
      {
        properties: {
          page: {
            size: { width: Math.round(A4_WIDTH_MM * MM_TO_TWIP), height: Math.round(297 * MM_TO_TWIP) },
            margin: {
              top: Math.round((letter.style.pageMargin + 4) * MM_TO_TWIP),
              bottom: Math.round((letter.style.pageMargin + 4) * MM_TO_TWIP),
              left: Math.round((letter.style.pageMargin + 4) * MM_TO_TWIP),
              right: Math.round((letter.style.pageMargin + 4) * MM_TO_TWIP),
            },
          },
        },
        children: body,
      },
    ],
  });
  return Packer.toBlob(doc);
}
