import { describe, expect, it } from "vitest";
import { phrasesFromLine } from "./text";

describe("phrasesFromLine", () => {
  it("splits English requirement lines on and/or and punctuation", () => {
    expect(phrasesFromLine("React and TypeScript or Vue")).toEqual(["React", "TypeScript", "Vue"]);
    expect(phrasesFromLine("SQL, Python; Git")).toEqual(["SQL", "Python", "Git"]);
  });

  it("splits Arabic requirement lines on standalone و / أو", () => {
    expect(phrasesFromLine("React و TypeScript أو Vue")).toEqual(["React", "TypeScript", "Vue"]);
    expect(phrasesFromLine("الخبرة في المحاسبة أو التسويق")).toEqual(["الخبرة في المحاسبة", "التسويق"]);
    expect(phrasesFromLine("إجادة Excel و Word")).toEqual(["إجادة Excel", "Word"]);
    expect(phrasesFromLine("Excel و Word و PowerPoint")).toEqual(["Excel", "Word", "PowerPoint"]);
  });

  it("splits on the Arabic comma and semicolon", () => {
    expect(phrasesFromLine("Excel، Word؛ PowerPoint")).toEqual(["Excel", "Word", "PowerPoint"]);
  });

  it("does not split on و inside or attached to a word", () => {
    expect(phrasesFromLine("الجودة والسلامة المهنية")).toEqual(["الجودة والسلامة المهنية"]);
    expect(phrasesFromLine("موارد بشرية")).toEqual(["موارد بشرية"]);
    expect(phrasesFromLine("مأوى")).toEqual(["مأوى"]);
  });
});
