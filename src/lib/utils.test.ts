// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { formatMonth, safeExternalUrl } from "./utils";

describe("safeExternalUrl", () => {
  it("accepts http(s) and bare domains", () => {
    expect(safeExternalUrl("https://example.com/jobs/1")).toBe("https://example.com/jobs/1");
    expect(safeExternalUrl("example.com/jobs")).toBe("https://example.com/jobs");
  });
  it("rejects scriptable and protocol-relative URLs", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "//evil.example/phish",
      "java\tscript:alert(1)",
      "",
      "not a url",
    ]) {
      expect(safeExternalUrl(bad)).toBeNull();
    }
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl(undefined)).toBeNull();
  });
});

describe("formatMonth", () => {
  it("formats a valid YYYY-MM", () => {
    expect(formatMonth("2026-01", "en")).toContain("2026");
  });
  it("does not roll an invalid month into another year", () => {
    expect(formatMonth("2026-13", "en")).toBe("2026-13");
    expect(formatMonth("2026-00", "en")).toBe("2026-00");
  });
});
