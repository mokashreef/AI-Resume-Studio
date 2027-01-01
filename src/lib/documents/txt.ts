import type { CoverLetter } from "@/types/application";
import type { ResumeBasics, ResumeDocument, ResumeLanguage } from "@/types/resume";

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

function range(start: string, end: string, current: boolean, language: ResumeLanguage): string {
  const from = month(start, language);
  const to = current ? (language === "ar" ? "حتى الآن" : "Present") : month(end, language);
  return [from, to].filter(Boolean).join(" — ");
}

export function buildResumeTxt(document: ResumeDocument): string {
  const language = document.meta.language;
  const lines: string[] = [];
  const title = document.basics.fullName;
  lines.push(title);
  if (document.basics.title) lines.push(document.basics.title);
  const contact = [document.basics.email, document.basics.phone, document.basics.location].filter(Boolean);
  if (contact.length) lines.push(contact.join(" | "));
  if (document.basics.links.length) lines.push(document.basics.links.map((link) => link.url).join(" | "));
  lines.push("");

  for (const section of document.sections) {
    if (!section.visible) continue;
    const heading = section.title.toUpperCase();
    let printed = false;
    const pushHeading = () => {
      if (!printed) {
        lines.push(heading);
        lines.push("=".repeat(Math.max(8, heading.length)));
        printed = true;
      }
    };

    if (section.type === "summary" && section.text) {
      pushHeading();
      lines.push(section.text, "");
    } else if (section.type === "experience") {
      section.items.forEach((item) => {
        pushHeading();
        lines.push(`${item.role || item.company}${item.company && item.role ? ` — ${item.company}` : ""}`);
        const dates = range(item.startDate, item.endDate, item.current, language);
        lines.push([dates, item.location].filter(Boolean).join(" | "));
        item.bullets.forEach((bullet) => lines.push(`- ${bullet}`));
        if (item.technologies.length) lines.push(`Tools: ${item.technologies.join(", ")}`);
        lines.push("");
      });
    } else if (section.type === "education") {
      section.items.forEach((item) => {
        pushHeading();
        lines.push([item.qualification, item.field].filter(Boolean).join(", ") || item.institution);
        lines.push([item.institution, item.location, range(item.startDate, item.endDate, false, language)].filter(Boolean).join(" | "));
        if (item.detail) lines.push(item.detail);
        lines.push("");
      });
    } else if (section.type === "skills") {
      pushHeading();
      section.groups.forEach((group) => lines.push(`${group.label}: ${group.items.join(", ")}`));
      lines.push("");
    } else if (section.type === "projects") {
      section.items.forEach((item) => {
        pushHeading();
        lines.push(item.name);
        if (item.role) lines.push(item.role);
        if (item.description) lines.push(item.description);
        item.bullets.forEach((bullet) => lines.push(`- ${bullet}`));
        const links = [item.url, item.repoUrl].filter(Boolean);
        if (links.length) lines.push(links.join(" | "));
        if (item.technologies.length) lines.push(`Technologies: ${item.technologies.join(", ")}`);
        lines.push("");
      });
    } else if (section.type === "certifications") {
      section.items.forEach((item) => {
        pushHeading();
        lines.push([item.name, item.issuer, item.date].filter(Boolean).join(" | "));
        if (item.url) lines.push(item.url);
      });
      if (printed) lines.push("");
    } else if (section.type === "languages") {
      pushHeading();
      lines.push(section.items.map((item) => `${item.name}${item.level ? ` (${item.level})` : ""}`).join(", "));
      lines.push("");
    } else if (section.type === "custom" && section.content) {
      pushHeading();
      lines.push(section.content, "");
    }
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export function buildCoverLetterTxt(letter: CoverLetter, basics: ResumeBasics): string {
  const header = [
    basics.fullName,
    basics.title,
    [basics.email, basics.phone, basics.location].filter(Boolean).join(" | "),
  ].filter(Boolean);
  return [...header, "", letter.content.trim(), ""].join("\n");
}
