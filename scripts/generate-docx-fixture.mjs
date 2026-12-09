/**
 * Generates the DOCX fixture used by src/lib/import/parseText.test.ts.
 *
 * The importer reads DOCX via mammoth, so the fixture must be a real OOXML
 * document. We build it with the `docx` package that the app already depends
 * on for export. Regenerate with: node scripts/generate-docx-fixture.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { Document, Packer, Paragraph, TextRun } from "docx";

const outFile = path.join(process.cwd(), "src", "lib", "import", "__fixtures__", "english-profile.docx");

const heading = (text) => new Paragraph({ heading: "Heading1", children: [new TextRun({ text, bold: true })] });
const body = (text) => new Paragraph({ children: [new TextRun({ text })] });
const bullet = (text) => new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text })] });

const doc = new Document({
  sections: [
    {
      children: [
        body("Alex Johnson"),
        body("Senior Frontend Engineer"),
        body("alex.johnson@example.com  |  +1 555 010 2030  |  https://github.com/alexj  |  https://alexj.dev"),

        heading("Professional Summary"),
        body("Frontend engineer focused on accessible, performant web applications."),

        heading("Work Experience"),
        body("Senior Frontend Engineer | Acme Corp | 2021 - 2024"),
        bullet("Led a team of four to rebuild the design system in React and TypeScript."),
        bullet("Reduced page load time by 40% through code-splitting and caching."),
        body("Frontend Developer | Globex Ltd | 2018 - 2021"),
        bullet("Built customer-facing dashboards with React, Redux and GraphQL."),

        heading("Education"),
        body("BSc Computer Science, University of Manchester, 2017"),

        heading("Technical Skills"),
        body("JavaScript, TypeScript, React, Node.js, GraphQL, SQL, Git, Docker"),

        heading("Projects"),
        body("Design Tokens CLI | A tool to sync design tokens across platforms | https://github.com/alexj/tokens"),

        heading("Certifications"),
        body("AWS Certified Developer - Associate, Amazon Web Services, 2022"),

        heading("Languages"),
        body("English (native), Spanish (intermediate)"),
      ],
    },
  ],
});

const buffer = await Packer.toBuffer(doc);
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, buffer);
console.log(`${outFile}: ${buffer.byteLength} bytes`);
