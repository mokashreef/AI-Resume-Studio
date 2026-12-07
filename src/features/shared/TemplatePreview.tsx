import type { ResumeDocument, ResumeStyle } from "@/types/resume";
import { cn } from "@/lib/utils";

/**
 * Lightweight paper preview used for template thumbnails and result cards.
 * It shares the accent, font and heading choices of the PDF renderer without
 * paying the cost of rasterising a real PDF for every card.
 */
export function TemplatePreview({
  document,
  style,
  className,
  compact = false,
}: {
  document: ResumeDocument;
  style: ResumeStyle;
  className?: string;
  compact?: boolean;
}) {
  const family =
    style.fontFamily === "serif"
      ? "var(--font-serif)"
      : style.fontFamily === "mono"
        ? "'IBM Plex Mono', monospace"
        : "var(--font-sans)";
  const rtl = document.meta.dir === "rtl";
  const twoColumn = style.templateId === "modern-professional" || style.templateId === "creative-professional";
  const scale = compact ? 0.72 : 1;
  const base = style.fontSize * scale;
  const accent = style.accentColor || "#1d5c4a";
  const visible = document.sections.filter((section) => section.visible);

  const summary = visible.find((section) => section.type === "summary");
  const experience = visible.find((section) => section.type === "experience");
  const skills = visible.find((section) => section.type === "skills");
  const education = visible.find((section) => section.type === "education");

  const headingClass = cn(
    "mb-[3px] mt-[6px] font-semibold uppercase tracking-[0.08em]",
    style.headingStyle === "underline" && "border-b pb-[2px]",
  );

  const headingStyle =
    style.headingStyle === "underline"
      ? { color: accent, borderColor: accent, fontSize: base * 0.92 }
      : style.headingStyle === "accent-bar"
        ? { color: accent, borderInlineStart: `2px solid ${accent}`, paddingInlineStart: 4, fontSize: base * 0.92 }
        : style.headingStyle === "boxed"
          ? { color: accent, backgroundColor: `${accent}18`, padding: "1px 4px", fontSize: base * 0.92 }
          : { color: accent, fontSize: base * 0.92 };

  const heading = (text: string) => (
    <p className={headingClass} style={headingStyle}>
      {style.headingCase === "upper" ? text.toUpperCase() : text}
    </p>
  );

  const contact = [document.basics.email, document.basics.phone, document.basics.location]
    .filter(Boolean)
    .join(" · ");

  const summaryBlock =
    summary && summary.type === "summary" ? (
      <div>
        {heading(summary.title)}
        <p style={{ fontSize: base * 0.82, lineHeight: 1.45 }}>{summary.text}</p>
      </div>
    ) : null;

  const experienceBlock =
    experience && experience.type === "experience" ? (
      <div>
        {heading(experience.title)}
        {experience.items.slice(0, 3).map((item) => (
          <div key={item.id} className="mb-[4px]">
            <div className="flex items-baseline justify-between gap-1">
              <p className="truncate font-semibold" style={{ fontSize: base * 0.86 }}>
                {item.role || item.company}
              </p>
              <p className="shrink-0" style={{ fontSize: base * 0.7, color: "#6b706b" }}>
                {[item.startDate, item.current ? "—" : item.endDate].filter(Boolean).join(" ")}
              </p>
            </div>
            {item.company ? (
              <p style={{ fontSize: base * 0.74, color: accent }}>{item.company}</p>
            ) : null}
            {item.bullets.slice(0, 2).map((bullet, index) => (
              <p key={index} className="flex gap-1" style={{ fontSize: base * 0.76, lineHeight: 1.4 }}>
                <span style={{ color: accent }}>•</span>
                <span className="line-clamp-2">{bullet}</span>
              </p>
            ))}
          </div>
        ))}
      </div>
    ) : null;

  const skillsBlock =
    skills && skills.type === "skills" ? (
      <div>
        {heading(skills.title)}
        {skills.groups.slice(0, 4).map((group) => (
          <p key={group.id} style={{ fontSize: base * 0.76, lineHeight: 1.45 }}>
            <span className="font-semibold" style={{ color: accent }}>
              {group.label}:{" "}
            </span>
            <span className="line-clamp-2">{group.items.join(" · ")}</span>
          </p>
        ))}
      </div>
    ) : null;

  const educationBlock =
    education && education.type === "education" ? (
      <div>
        {heading(education.title)}
        {education.items.slice(0, 3).map((item) => (
          <div key={item.id} className="mb-[3px]">
            <p className="font-semibold" style={{ fontSize: base * 0.8 }}>
              {item.qualification || item.institution}
            </p>
            <p style={{ fontSize: base * 0.72, color: "#6b706b" }}>
              {[item.institution, item.endDate].filter(Boolean).join(" · ")}
            </p>
          </div>
        ))}
      </div>
    ) : null;

  const side = (
    <div
      key="side"
      style={
        style.templateId === "modern-professional"
          ? { backgroundColor: accent, color: "#fff", padding: 10, width: "35%", flexShrink: 0 }
          : { backgroundColor: `${accent}12`, padding: 10, width: "35%", flexShrink: 0, borderInlineEnd: `1px solid ${accent}33` }
      }
    >
      <p className="font-semibold" style={{ fontSize: base * 1.05, color: "#fff" }}>
        {document.basics.fullName}
      </p>
      {document.basics.title ? (
        <p style={{ fontSize: base * 0.76, opacity: 0.9 }}>{document.basics.title}</p>
      ) : null}
      <div className="mt-[6px] space-y-[2px]" style={{ fontSize: base * 0.68, opacity: 0.92 }}>
        {document.basics.email ? <p className="truncate">{document.basics.email}</p> : null}
        {document.basics.phone ? <p>{document.basics.phone}</p> : null}
        {document.basics.location ? <p className="truncate">{document.basics.location}</p> : null}
        {document.basics.links.slice(0, 2).map((link) => (
          <p key={link.label} className="truncate">
            {link.url.replace(/^https?:\/\//, "")}
          </p>
        ))}
      </div>
      <div style={{ color: style.templateId === "modern-professional" ? "#fff" : accent }}>
        {skillsBlock}
        {educationBlock}
      </div>
    </div>
  );

  const main = (
    <div key="main" className="min-w-0 flex-1">
      {twoColumn ? null : (
        <div
          className={cn(
            "mb-[7px] pb-[5px]",
            style.templateId === "classic-corporate" || style.templateId === "executive" || style.templateId === "academic"
              ? "text-center"
              : "text-start",
          )}
          style={{ borderBottom: `1px solid ${accent}44` }}
        >
          <p className="font-bold leading-tight" style={{ fontSize: base * 1.7, color: accent }}>
            {document.basics.fullName}
          </p>
          {document.basics.title ? (
            <p style={{ fontSize: base * 0.9, color: accent }}>{document.basics.title}</p>
          ) : null}
          <p style={{ fontSize: base * 0.68, color: "#6b706b" }}>{contact}</p>
        </div>
      )}
      {summaryBlock}
      {experienceBlock}
      {!twoColumn ? skillsBlock : null}
      {educationBlock && !twoColumn ? educationBlock : null}
    </div>
  );

  return (
    <div
      dir={rtl ? "rtl" : "ltr"}
      className={cn(
        "relative mx-auto aspect-[210/297] w-full overflow-hidden bg-white text-[#1b1f1d] shadow-sm",
        className,
      )}
      style={{ fontFamily: family, padding: compact ? 9 : 16 }}
    >
      <div className="flex h-full gap-[8px]">{twoColumn ? [side, main] : main}</div>
      {style.templateId === "technical-developer" ? (
        <span
          className="absolute bottom-1 end-2 font-mono"
          style={{ fontSize: 5, color: `${accent}99` }}
        >
          {"</>"}
        </span>
      ) : null}
    </div>
  );
}
