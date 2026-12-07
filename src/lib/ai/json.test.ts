import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AIServiceError } from "@/types/ai";
import { extractJsonObject, parseWithSchema } from "./json";

const schema = z.object({
  title: z.string(),
  skills: z.array(z.string()).min(1),
});

describe("structured AI JSON", () => {
  it("extracts a fenced JSON object with surrounding prose", () => {
    const raw = 'Here you go:\n```json\n{"title":"Ops","skills":["SQL"]}\n```\nDone.';
    expect(extractJsonObject(raw)).toEqual({ title: "Ops", skills: ["SQL"] });
  });

  it("repairs trailing commas outside strings", () => {
    const parsed = parseWithSchema(schema, '{"title":"Ops","skills":["SQL",],}');
    expect(parsed).toEqual({ title: "Ops", skills: ["SQL"] });
  });

  it("rejects a truncated object instead of silently closing it", () => {
    let error: unknown;
    try {
      parseWithSchema(schema, '{"title":"Ops","skills":["SQL"');
    } catch (reason) {
      error = reason;
    }
    expect(error).toBeInstanceOf(AIServiceError);
    expect((error as AIServiceError).code).toBe("invalid-response");
    expect((error as AIServiceError).message).toMatch(/truncated/i);
  });

  it("rejects malformed JSON", () => {
    expect(() => extractJsonObject('{"title": Ops}')).toThrow(AIServiceError);
  });

  it("rejects a response missing a required field", () => {
    let error: unknown;
    try {
      parseWithSchema(schema, '{"title":"Ops"}');
    } catch (reason) {
      error = reason;
    }
    expect(error).toBeInstanceOf(AIServiceError);
    expect((error as AIServiceError).code).toBe("invalid-response");
    expect((error as AIServiceError).message).toMatch(/skills/i);
  });

  it("rejects an empty required array", () => {
    expect(() => parseWithSchema(schema, '{"title":"Ops","skills":[]}')).toThrow(AIServiceError);
  });
});
