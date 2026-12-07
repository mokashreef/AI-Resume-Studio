import { Document, Page, Text, View, Link } from "@react-pdf/renderer";
import type { CoverLetter } from "@/types/application";
import type { ResumeBasics } from "@/types/resume";
import { registerPdfFonts } from "./fonts";
import { makeTokens } from "./theme";

export interface CoverLetterPdfProps {
  letter: CoverLetter;
  basics: ResumeBasics;
}

export function CoverLetterPdf({ letter, basics }: CoverLetterPdfProps) {
  registerPdfFonts();
  const tokens = makeTokens(letter.style, letter.language);
  const paragraphs = letter.content.split(/\n\s*\n|\n/).filter((part) => part.trim());
  const today = new Intl.DateTimeFormat(letter.language === "ar" ? "ar-u-nu-latn" : "en", {
    dateStyle: "long",
  }).format(new Date());

  return (
    <Document title={letter.title} author={basics.fullName}>
      <Page
        size="A4"
        style={{
          paddingTop: tokens.margin + 6,
          paddingBottom: tokens.margin + 6,
          paddingLeft: tokens.margin + 4,
          paddingRight: tokens.margin + 4,
          fontFamily: tokens.family,
          fontSize: tokens.body + 0.6,
          color: tokens.text,
          backgroundColor: "#ffffff",
        }}
      >
        <View style={{ borderBottomWidth: 1.2, borderColor: tokens.accent, paddingBottom: 8, marginBottom: 16 }}>
          <Text style={{ fontFamily: tokens.family, fontSize: 24, fontWeight: tokens.bolder, color: tokens.text }}>
            {basics.fullName}
          </Text>
          {basics.title ? (
            <Text style={{ fontFamily: tokens.family, fontSize: 11, color: tokens.accent, marginTop: 2 }}>{basics.title}</Text>
          ) : null}
          <View style={{ flexDirection: tokens.rtl ? "row-reverse" : "row", flexWrap: "wrap", marginTop: 5 }}>
            {[basics.email, basics.phone, basics.location].filter(Boolean).map((item, index) => (
              <Text
                key={index}
                style={{
                  fontFamily: tokens.family,
                  fontSize: 8.5,
                  color: tokens.muted,
                  marginRight: tokens.rtl ? 0 : 10,
                  marginLeft: tokens.rtl ? 10 : 0,
                }}
              >
                {item}
              </Text>
            ))}
            {basics.links.map((link, index) => (
              <Link
                key={index}
                src={link.url}
                style={{
                  fontFamily: tokens.family,
                  fontSize: 8.5,
                  color: tokens.muted,
                  textDecoration: "none",
                  marginRight: tokens.rtl ? 0 : 10,
                  marginLeft: tokens.rtl ? 10 : 0,
                }}
              >
                {link.label}
              </Link>
            ))}
          </View>
        </View>

        <Text style={{ fontFamily: tokens.family, fontSize: tokens.small, color: tokens.muted, marginBottom: 14, textAlign: tokens.rtl ? "right" : "left" }}>
          {today}
        </Text>

        {letter.company || letter.targetRole ? (
          <View style={{ marginBottom: 14 }}>
            {letter.company ? (
              <Text style={{ fontFamily: tokens.family, fontSize: tokens.body + 0.6, fontWeight: 700 }}>
                {letter.company}
              </Text>
            ) : null}
            {letter.targetRole ? (
              <Text style={{ fontFamily: tokens.family, fontSize: tokens.small, color: tokens.muted }}>{letter.targetRole}</Text>
            ) : null}
          </View>
        ) : null}

        {paragraphs.map((paragraph, index) => (
          <Text
            key={index}
            style={{
              fontFamily: tokens.family,
              fontSize: tokens.body + 0.8,
              lineHeight: 1.6,
              marginBottom: 9,
              textAlign: tokens.rtl ? "right" : "left",
            }}
          >
            {paragraph}
          </Text>
        ))}

        <Text
          fixed
          style={{
            position: "absolute",
            bottom: 14,
            left: tokens.margin,
            right: tokens.margin,
            fontFamily: tokens.family,
            fontSize: 7,
            color: tokens.muted,
            textAlign: "center",
          }}
          render={({ pageNumber, totalPages }) => (totalPages > 1 ? `${pageNumber} / ${totalPages}` : "")}
        />
      </Page>
    </Document>
  );
}
