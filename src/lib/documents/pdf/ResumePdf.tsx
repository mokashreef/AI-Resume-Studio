import { Document, Page, Text, View, Link, StyleSheet } from "@react-pdf/renderer";
import type {
  CertificationItem,
  EducationItem,
  ExperienceItem,
  LanguageItem,
  ProjectItem,
  ResumeBasics,
  ResumeDocument,
  ResumeSection,
  ResumeStyle,
  SectionType,
} from "@/types/resume";
import { translate } from "@/lib/i18n";
import { makeTokens, pdfRange, type PdfTokens } from "./theme";
import { registerPdfFonts } from "./fonts";

/** Mix a hex color with white to create a soft tint (used by banded templates). */
function tint(hex: string, amount: number): string {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? value.split("").map((char) => char + char).join("") : value;
  const num = Number.parseInt(full.slice(0, 6) || "1d5c4a", 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const mix = (channel: number) => Math.round(channel + (255 - channel) * amount);
  return `#${[mix(r), mix(g), mix(b)].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

interface SectionProps {
  title: string;
  tokens: PdfTokens;
  variant: "minimal" | "modern" | "classic" | "technical" | "executive" | "creative" | "academic";
  index?: number;
  children: React.ReactNode;
}

function SectionHeading({ title, tokens, variant, index }: Omit<SectionProps, "children">) {
  const label = tokens.upper ? title.toUpperCase() : title;
  const base = {
    fontFamily: tokens.family,
    fontWeight: tokens.bolder,
    fontSize: tokens.heading,
    letterSpacing: variant === "executive" ? 1.2 : variant === "technical" ? 0.4 : 0.6,
    color: variant === "creative" || variant === "modern" ? tokens.accent : tokens.text,
  } as const;

  if (variant === "technical") {
    return (
      <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", alignItems: "center", marginBottom: 4 }}>
        <Text style={{ ...base, color: tokens.accent, marginRight: tokens.rtl ? 0 : 4, marginLeft: tokens.rtl ? 4 : 0 }}>
          {tokens.rtl ? "‹" : "›"}
        </Text>
        <Text style={base}>{label}</Text>
      </View>
    );
  }

  if (variant === "creative") {
    return (
      <View style={{ marginBottom: 4 }}>
        <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", alignItems: "baseline" }}>
          <Text style={{ ...base, color: tokens.accent, fontSize: tokens.tiny, marginRight: tokens.rtl ? 0 : 6, marginLeft: tokens.rtl ? 6 : 0 }}>
            {String((index ?? 0) + 1).padStart(2, "0")}
          </Text>
          <Text style={{ ...base, fontWeight: 400 }}>{label}</Text>
        </View>
        <View style={{ height: 0.7, backgroundColor: tint(tokens.accent, 0.55), marginTop: 2 }} />
      </View>
    );
  }

  if (variant === "executive") {
    return (
      <View style={{ marginBottom: 5 }}>
        <Text style={{ ...base, fontSize: tokens.small, color: tokens.muted }}>{label}</Text>
        <View style={{ height: 0.6, width: 26, backgroundColor: tokens.accent, marginTop: 3 }} />
      </View>
    );
  }

  if (variant === "modern") {
    return (
      <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", alignItems: "center", marginBottom: 5 }}>
        <View style={{ width: 3, height: tokens.heading + 1, backgroundColor: tokens.accent, borderRadius: 2 }} />
        <Text style={{ ...base, marginLeft: tokens.rtl ? 0 : 5, marginRight: tokens.rtl ? 5 : 0 }}>{label}</Text>
      </View>
    );
  }

  if (variant === "academic") {
    return (
      <View style={{ marginBottom: 5 }}>
        <Text style={{ ...base, fontSize: tokens.small, letterSpacing: 0.9 }}>{label}</Text>
        <View style={{ height: 0.5, backgroundColor: tokens.text, marginTop: 2, opacity: 0.55 }} />
      </View>
    );
  }

  return (
    <View style={{ marginBottom: 4 }}>
      <Text style={base}>{label}</Text>
      <View
        style={{
          height: variant === "classic" ? 1 : 0.6,
          backgroundColor: variant === "classic" ? tokens.text : tokens.line,
          marginTop: 2,
          opacity: variant === "classic" ? 0.7 : 1,
        }}
      />
    </View>
  );
}

function Section({ title, tokens, variant, index, children }: SectionProps) {
  return (
    <View style={{ marginBottom: tokens.sectionGap }} wrap>
      <SectionHeading title={title} tokens={tokens} variant={variant} index={index} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { lineHeight: 1.4 },
});

function ContactLine({
  basics,
  tokens,
  align = "left",
}: {
  basics: ResumeBasics;
  tokens: PdfTokens;
  align?: "left" | "center" | "right";
}) {
  const items = [basics.email, basics.phone, basics.location].filter(Boolean) as string[];
  const justify = align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start";
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: justify, rowGap: 2 }}>
      {items.map((item, index) => (
        <Text
          key={index}
          style={{
            fontFamily: tokens.family,
            fontSize: tokens.small,
            color: tokens.muted,
            marginRight: tokens.rtl || index === items.length - 1 ? 0 : 6,
            marginLeft: tokens.rtl && index < items.length - 1 ? 6 : 0,
          }}
        >
          {item}
        </Text>
      ))}
      {basics.links.map((link, index) => (
        <Link
          key={`${link.label}-${index}`}
          src={link.url}
          style={{
            fontFamily: tokens.family,
            fontSize: tokens.small,
            color: tokens.muted,
            textDecoration: "none",
            marginLeft: tokens.rtl || index === basics.links.length - 1 ? 0 : 6,
            marginRight: tokens.rtl && index < basics.links.length - 1 ? 6 : 0,
          }}
        >
          {link.label}
        </Link>
      ))}
    </View>
  );
}

function Summary({ text, tokens }: { text: string; tokens: PdfTokens }) {
  if (!text) return null;
  return (
    <Text style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.text, lineHeight: tokens.lineHeight, textAlign: tokens.rtl ? "right" : "left" }}>
      {text}
    </Text>
  );
}

function ExperienceList({ items, tokens }: { items: ExperienceItem[]; tokens: PdfTokens }) {
  const present = translate(tokens.language, "common.present");
  return (
    <View>
      {items.map((item, index) => (
        <View key={item.id} style={{ marginBottom: index === items.length - 1 ? 0 : tokens.gap }}>
          <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <Text
              style={{
                fontFamily: tokens.family,
                fontWeight: tokens.bolder,
                fontSize: tokens.title,
                color: tokens.text,
                flex: 1,
                textAlign: tokens.rtl ? "right" : "left",
              }}
            >
              {item.role || item.company}
            </Text>
            <Text style={{ fontFamily: tokens.family, fontSize: tokens.small, color: tokens.muted, textAlign: tokens.rtl ? "left" : "right" }}>
              {pdfRange(item.startDate, item.endDate, item.current, tokens.language, present)}
            </Text>
          </View>
          {(item.company || item.location) && (
            <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", justifyContent: "space-between", marginTop: 1 }}>
              <Text style={{ fontFamily: tokens.family, fontSize: tokens.small, color: tokens.accent, fontWeight: 500 }}>{item.company}</Text>
              <Text style={{ fontFamily: tokens.family, fontSize: tokens.small, color: tokens.muted }}>{item.location}</Text>
            </View>
          )}
          <View style={{ marginTop: 3 }}>
            {item.bullets.map((bullet, bulletIndex) => (
              <View key={bulletIndex} style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", alignItems: "flex-start", marginBottom: 1.5 }}>
                <Text style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.muted, width: 10 }}>•</Text>
                <Text style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.text, lineHeight: tokens.lineHeight, flex: 1, textAlign: tokens.rtl ? "right" : "left" }}>
                  {bullet}
                </Text>
              </View>
            ))}
          </View>
          {item.technologies.length > 0 && (
            <Text style={{ fontFamily: tokens.family, fontSize: tokens.tiny, color: tokens.muted, marginTop: 2, textAlign: tokens.rtl ? "right" : "left" }}>
              {item.technologies.join(" · ")}
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

function ProjectList({ items, tokens }: { items: ProjectItem[]; tokens: PdfTokens }) {
  return (
    <View>
      {items.map((item, index) => (
        <View key={item.id} style={{ marginBottom: index === items.length - 1 ? 0 : tokens.gap }}>
          <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <Text style={{ fontFamily: tokens.family, fontWeight: tokens.bolder, fontSize: tokens.title, color: tokens.text, flex: 1, textAlign: tokens.rtl ? "right" : "left" }}>
              {item.name}
            </Text>
            <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row" }}>
              {item.url ? (
                <Link src={item.url} style={{ fontFamily: tokens.family, fontSize: tokens.tiny, color: tokens.accent, textDecoration: "none", marginLeft: tokens.rtl ? 0 : 5, marginRight: tokens.rtl ? 5 : 0 }}>
                  {translate(tokens.language, "profile.projectUrl")}
                </Link>
              ) : null}
              {item.repoUrl ? (
                <Link src={item.repoUrl} style={{ fontFamily: tokens.family, fontSize: tokens.tiny, color: tokens.accent, textDecoration: "none", marginLeft: tokens.rtl ? 0 : 5, marginRight: tokens.rtl ? 5 : 0 }}>
                  GitHub
                </Link>
              ) : null}
            </View>
          </View>
          {item.role ? (
            <Text style={{ fontFamily: tokens.family, fontSize: tokens.small, color: tokens.muted, textAlign: tokens.rtl ? "right" : "left" }}>{item.role}</Text>
          ) : null}
          {item.description ? (
            <Text style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.text, lineHeight: tokens.lineHeight, marginTop: 1, textAlign: tokens.rtl ? "right" : "left" }}>
              {item.description}
            </Text>
          ) : null}
          {item.bullets.map((bullet, bulletIndex) => (
            <View key={bulletIndex} style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", marginTop: 1 }}>
              <Text style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.muted, width: 10 }}>•</Text>
              <Text style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.text, lineHeight: tokens.lineHeight, flex: 1, textAlign: tokens.rtl ? "right" : "left" }}>
                {bullet}
              </Text>
            </View>
          ))}
          {item.technologies.length > 0 && (
            <Text style={{ fontFamily: tokens.family, fontSize: tokens.tiny, color: tokens.muted, marginTop: 2, textAlign: tokens.rtl ? "right" : "left" }}>
              {item.technologies.join(" · ")}
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

function EducationList({ items, tokens }: { items: EducationItem[]; tokens: PdfTokens }) {
  const present = translate(tokens.language, "common.present");
  return (
    <View>
      {items.map((item, index) => (
        <View key={item.id} style={{ marginBottom: index === items.length - 1 ? 0 : tokens.gap }}>
          <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <Text style={{ fontFamily: tokens.family, fontWeight: tokens.bolder, fontSize: tokens.title, color: tokens.text, flex: 1, textAlign: tokens.rtl ? "right" : "left" }}>
              {[item.qualification, item.field].filter(Boolean).join(", ") || item.institution}
            </Text>
            <Text style={{ fontFamily: tokens.family, fontSize: tokens.small, color: tokens.muted }}>
              {pdfRange(item.startDate, item.endDate, false, tokens.language, present)}
            </Text>
          </View>
          <Text style={{ fontFamily: tokens.family, fontSize: tokens.small, color: tokens.accent, textAlign: tokens.rtl ? "right" : "left" }}>
            {[item.institution, item.location].filter(Boolean).join(" — ")}
          </Text>
          {item.detail ? (
            <Text style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.text, marginTop: 1, lineHeight: tokens.lineHeight, textAlign: tokens.rtl ? "right" : "left" }}>
              {item.detail}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function SkillsList({
  groups,
  tokens,
  inline = false,
}: {
  groups: Array<{ label: string; items: string[] }>;
  tokens: PdfTokens;
  inline?: boolean;
}) {
  if (inline) {
    return (
      <View>
        {groups.map((group, index) => (
          <Text
            key={index}
            style={{
              fontFamily: tokens.family,
              fontSize: tokens.body,
              color: tokens.text,
              lineHeight: tokens.lineHeight,
              marginBottom: 1.5,
              textAlign: tokens.rtl ? "right" : "left",
            }}
          >
            <Text style={{ fontWeight: tokens.bolder, color: tokens.accent }}>{group.label}: </Text>
            {group.items.join(" · ")}
          </Text>
        ))}
      </View>
    );
  }
  return (
    <View>
      {groups.map((group, index) => (
        <View key={index} style={{ marginBottom: index === groups.length - 1 ? 0 : 3 }}>
          <Text style={{ fontFamily: tokens.family, fontSize: tokens.tiny, color: tokens.muted, marginBottom: 1, textAlign: tokens.rtl ? "right" : "left" }}>
            {group.label}
          </Text>
          <Text style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.text, lineHeight: tokens.lineHeight, textAlign: tokens.rtl ? "right" : "left" }}>
            {group.items.join(" · ")}
          </Text>
        </View>
      ))}
    </View>
  );
}

function CertificationList({ items, tokens }: { items: CertificationItem[]; tokens: PdfTokens }) {
  return (
    <View>
      {items.map((item, index) => (
        <View key={item.id} style={{ marginBottom: index === items.length - 1 ? 0 : 2 }}>
          <Text style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.text, textAlign: tokens.rtl ? "right" : "left" }}>
            {item.name}
            {item.date ? <Text style={{ color: tokens.muted, fontSize: tokens.tiny }}>{`  ${item.date}`}</Text> : null}
          </Text>
          {item.issuer ? (
            <Text style={{ fontFamily: tokens.family, fontSize: tokens.tiny, color: tokens.muted, textAlign: tokens.rtl ? "right" : "left" }}>{item.issuer}</Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function LanguageList({ items, tokens }: { items: LanguageItem[]; tokens: PdfTokens }) {
  return (
    <Text style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.text, lineHeight: tokens.lineHeight, textAlign: tokens.rtl ? "right" : "left" }}>
      {items.map((item) => `${item.name}${item.level ? ` (${item.level})` : ""}`).join(" · ")}
    </Text>
  );
}

function CustomContent({ content, tokens }: { content: string; tokens: PdfTokens }) {
  if (!content) return null;
  return content.split(/\n+/).map((paragraph, index) => (
    <Text
      key={index}
      style={{ fontFamily: tokens.family, fontSize: tokens.body, color: tokens.text, lineHeight: tokens.lineHeight, marginBottom: 2, textAlign: tokens.rtl ? "right" : "left" }}
    >
      {paragraph}
    </Text>
  ));
}

function SectionContent({
  section,
  tokens,
  variant,
  compact = false,
  index = 0,
}: {
  section: ResumeSection;
  tokens: PdfTokens;
  variant: SectionProps["variant"];
  compact?: boolean;
  index?: number;
}) {
  if (!section.visible) return null;
  const body = (() => {
    switch (section.type) {
      case "summary":
        return section.text ? <Section title={section.title} tokens={tokens} variant={variant} index={index}><Summary text={section.text} tokens={tokens} /></Section> : null;
      case "experience":
        return section.items.length ? <Section title={section.title} tokens={tokens} variant={variant} index={index}><ExperienceList items={section.items} tokens={tokens} /></Section> : null;
      case "education":
        return section.items.length ? <Section title={section.title} tokens={tokens} variant={variant} index={index}><EducationList items={section.items} tokens={tokens} /></Section> : null;
      case "skills":
        return section.groups.length ? <Section title={section.title} tokens={tokens} variant={variant} index={index}><SkillsList groups={section.groups} tokens={tokens} inline={compact} /></Section> : null;
      case "projects":
        return section.items.length ? <Section title={section.title} tokens={tokens} variant={variant} index={index}><ProjectList items={section.items} tokens={tokens} /></Section> : null;
      case "certifications":
        return section.items.length ? <Section title={section.title} tokens={tokens} variant={variant} index={index}><CertificationList items={section.items} tokens={tokens} /></Section> : null;
      case "languages":
        return section.items.length ? <Section title={section.title} tokens={tokens} variant={variant} index={index}><LanguageList items={section.items} tokens={tokens} /></Section> : null;
      case "custom":
        return section.content ? <Section title={section.title} tokens={tokens} variant={variant} index={index}><CustomContent content={section.content} tokens={tokens} /></Section> : null;
      default:
        return null;
    }
  })();
  return body;
}

function NameBlock({
  document,
  tokens,
  variant,
}: {
  document: ResumeDocument;
  tokens: PdfTokens;
  variant: SectionProps["variant"];
}) {
  const { basics } = document;
  const align = variant === "classic" || variant === "academic" || variant === "executive" ? "center" : "left";
  const nameStyle = {
    fontFamily: tokens.family,
    fontSize: tokens.name,
    fontWeight: tokens.bolder,
    color: variant === "creative" || variant === "modern" ? tokens.accent : tokens.text,
    letterSpacing: variant === "executive" ? 1.4 : variant === "technical" ? -0.4 : 0,
    textAlign: (align === "center" ? "center" : tokens.rtl ? "right" : "left") as "center" | "right" | "left",
    lineHeight: 1.05,
  };

  if (variant === "technical") {
    return (
      <View style={{ marginBottom: tokens.sectionGap }}>
        <Text style={nameStyle}>
          <Text style={{ color: tokens.accent }}>{"> "}</Text>
          {basics.fullName}
          <Text style={{ color: tokens.accent }}>_</Text>
        </Text>
        {basics.title ? (
          <Text style={{ fontFamily: tokens.family, fontSize: tokens.title, color: tokens.muted, marginTop: 2 }}>{basics.title}</Text>
        ) : null}
        <View style={{ height: 0.6, backgroundColor: tokens.line, marginVertical: 5, borderStyle: "dashed" }} />
        <ContactLine basics={basics} tokens={tokens} align="left" />
      </View>
    );
  }

  if (variant === "creative") {
    return (
      <View style={{ marginBottom: tokens.sectionGap }}>
        <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row" }}>
          <View style={{ width: 5, backgroundColor: tokens.accent, marginRight: tokens.rtl ? 0 : 10, marginLeft: tokens.rtl ? 10 : 0 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ ...nameStyle, color: tokens.text, fontSize: tokens.name * 0.92 }}>{basics.fullName}</Text>
            {basics.title ? (
              <Text style={{ fontFamily: tokens.family, fontSize: tokens.title, color: tokens.accent, letterSpacing: 1, textTransform: "uppercase", marginTop: 2, textAlign: tokens.rtl ? "right" : "left" }}>
                {basics.title}
              </Text>
            ) : null}
            <View style={{ marginTop: 5 }}>
              <ContactLine basics={basics} tokens={tokens} align={tokens.rtl ? "right" : "left"} />
            </View>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={{ marginBottom: tokens.sectionGap }}>
      <Text style={nameStyle}>{basics.fullName}</Text>
      {basics.title ? (
        <Text
          style={{
            fontFamily: tokens.family,
            fontSize: tokens.title,
            color: variant === "executive" ? tokens.accent : tokens.muted,
            marginTop: variant === "executive" ? 4 : 2,
            letterSpacing: variant === "executive" ? 1.6 : 0,
            textTransform: variant === "executive" ? "uppercase" : "none",
            textAlign: align === "center" ? "center" : tokens.rtl ? "right" : "left",
          }}
        >
          {basics.title}
        </Text>
      ) : null}
      {variant === "classic" && (
        <View style={{ borderTopWidth: 1, borderBottomWidth: 0.4, borderColor: tokens.text, paddingVertical: 3, marginTop: 6, opacity: 0.85 }}>
          <ContactLine basics={basics} tokens={tokens} align="center" />
        </View>
      )}
      {variant === "classic" ? null : variant === "executive" ? (
        <View style={{ marginTop: 7 }}>
          <View style={{ height: 0.7, backgroundColor: tokens.accent, width: "100%", marginBottom: 6 }} />
          <ContactLine basics={basics} tokens={tokens} align="center" />
        </View>
      ) : variant === "academic" ? (
        <View style={{ marginTop: 4 }}>
          <Text style={{ fontFamily: tokens.family, fontSize: tokens.tiny, letterSpacing: 2, color: tokens.muted, textAlign: "center", marginBottom: 3 }}>
            CURRICULUM VITAE
          </Text>
          <ContactLine basics={basics} tokens={tokens} align="center" />
        </View>
      ) : variant === "modern" ? (
        <View style={{ marginTop: 6, paddingTop: 5, borderTopWidth: 0.8, borderColor: tokens.line }}>
          <ContactLine basics={basics} tokens={tokens} align="left" />
        </View>
      ) : (
        <View style={{ marginTop: 4 }}>
          <ContactLine basics={basics} tokens={tokens} align="left" />
        </View>
      )}
    </View>
  );
}

function Footer({ tokens }: { tokens: PdfTokens }) {
  return (
    <Text
      fixed
      style={{
        position: "absolute",
        bottom: 12,
        left: tokens.margin,
        right: tokens.margin,
        fontFamily: tokens.family,
        fontSize: tokens.tiny,
        color: tokens.muted,
        textAlign: "center",
      }}
      render={({ pageNumber, totalPages }) =>
        totalPages > 1 ? `${pageNumber} / ${totalPages}` : ""
      }
    />
  );
}

function PageFrame({
  document,
  style,
  variant,
  layout,
  sidebarTypes,
  mainTypes,
}: {
  document: ResumeDocument;
  style: ResumeStyle;
  variant: SectionProps["variant"];
  layout: "single" | "two-column";
  sidebarTypes?: SectionType[];
  mainTypes?: SectionType[];
}) {
  const tokens = makeTokens(style, document.meta.language);
  const sections = document.sections.filter((section) => section.visible);
  const sidebar = layout === "two-column" ? sections.filter((section) => sidebarTypes?.includes(section.type)) : [];
  const main = layout === "two-column" ? sections.filter((section) => mainTypes?.includes(section.type)) : sections;
  const rest = layout === "two-column" ? sections.filter((section) => !sidebarTypes?.includes(section.type) && !mainTypes?.includes(section.type)) : [];

  const pageStyle = {
    size: "A4" as const,
    style: {
      paddingTop: tokens.margin,
      paddingBottom: tokens.margin + 10,
      paddingLeft: tokens.margin,
      paddingRight: tokens.margin,
      fontFamily: tokens.family,
      fontSize: tokens.body,
      color: tokens.text,
      backgroundColor: "#ffffff",
    },
  };

  if (layout === "two-column") {
    const sidebarOnRight = variant === "creative";
    const actualRight = sidebarOnRight !== tokens.rtl;
    const bandColor = variant === "modern" ? tint(tokens.accent, 0.91) : tint(tokens.accent, 0.94);
    return (
      <Document>
        <Page {...pageStyle}>
          <NameBlock document={document} tokens={tokens} variant={variant} />
          <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", alignItems: "flex-start" }}>
            <View
              style={{
                width: "31%",
                backgroundColor: bandColor,
                padding: 9,
                paddingRight: actualRight ? 9 : 12,
                paddingLeft: actualRight ? 12 : 9,
                borderRadius: 3,
                marginRight: actualRight ? 0 : 12,
                marginLeft: actualRight ? 12 : 0,
              }}
            >
              {sidebar.map((section, index) => (
                <SectionContent key={section.id} section={section} tokens={tokens} variant={variant} compact index={index} />
              ))}
            </View>
            <View style={{ flex: 1 }}>
              {main.map((section, index) => (
                <SectionContent key={section.id} section={section} tokens={tokens} variant={variant} index={sidebar.length + index} />
              ))}
              {rest.map((section, index) => (
                <SectionContent key={section.id} section={section} tokens={tokens} variant={variant} index={sidebar.length + main.length + index} />
              ))}
            </View>
          </View>
          <Footer tokens={tokens} />
        </Page>
      </Document>
    );
  }

  return (
    <Document>
      <Page {...pageStyle}>
        <NameBlock document={document} tokens={tokens} variant={variant} />
        {main.map((section) => (
          <SectionContent key={section.id} section={section} tokens={tokens} variant={variant} />
        ))}
        <Footer tokens={tokens} />
      </Page>
    </Document>
  );
}

export interface ResumePdfProps {
  document: ResumeDocument;
  style: ResumeStyle;
}

export function ResumePdf({ document, style }: ResumePdfProps) {
  registerPdfFonts();
  const templateId = style.templateId;

  switch (templateId) {
    case "modern-professional":
      return (
        <PageFrame
          document={document}
          style={style}
          variant="modern"
          layout="two-column"
          sidebarTypes={["skills", "languages", "certifications"]}
          mainTypes={["summary", "experience", "projects", "education"]}
        />
      );
    case "creative-professional":
      return (
        <PageFrame
          document={document}
          style={style}
          variant="creative"
          layout="two-column"
          sidebarTypes={["summary", "skills", "languages"]}
          mainTypes={["experience", "projects", "education", "certifications"]}
        />
      );
    case "classic-corporate":
      return <PageFrame document={document} style={style} variant="classic" layout="single" />;
    case "technical-developer":
      return <PageFrame document={document} style={style} variant="technical" layout="single" />;
    case "executive":
      return <PageFrame document={document} style={style} variant="executive" layout="single" />;
    case "academic":
      return <PageFrame document={document} style={style} variant="academic" layout="single" />;
    case "ats-minimal":
    default:
      return <PageFrame document={document} style={style} variant="minimal" layout="single" />;
  }
}

export { styles as pdfStyles, tint };
