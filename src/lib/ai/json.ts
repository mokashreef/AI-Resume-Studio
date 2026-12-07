import { z } from "zod";
import { AIServiceError } from "@/types/ai";
import { redactSecrets } from "@/lib/security/secrets";

/** Strip BOM/zero-width characters and optional markdown fences. */
function unwrap(raw: string): string {
  const trimmed = raw.replace(/^\uFEFF/, "").replace(/[\u200B-\u200D\u2060]/g, "").trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)(?:```|$)/i.exec(trimmed);
  return (fenced?.[1] ?? trimmed).trim();
}

/**
 * Remove trailing commas only when they are outside string literals. This is a
 * safe JSON5-style repair; it never invents missing values or closes truncated
 * arrays, which would risk accepting a partial model response.
 */
function removeTrailingCommas(text: string): string {
  let output = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (inString) {
      output += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      output += char;
      continue;
    }
    if (char === ",") {
      let next = i + 1;
      while (next < text.length && /\s/.test(text[next]!)) next += 1;
      if (text[next] === "}" || text[next] === "]") continue;
    }
    output += char;
  }
  return output;
}

function findBalancedObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/**
 * Models are instructed to return bare JSON, but they sometimes wrap it in
 * prose or fences. This extracts the first balanced object, applies safe
 * repairs (fences/trailing commas), then validates it.
 *
 * A truncated object is rejected rather than closed automatically: accepting it
 * would silently drop later requirements from a job analysis.
 */
export function extractJsonObject(raw: string): unknown {
  const candidate = unwrap(raw);

  try {
    return JSON.parse(candidate);
  } catch {
    // Fall through to safe repair and balanced-brace scan.
  }

  const repaired = removeTrailingCommas(candidate);
  try {
    return JSON.parse(repaired);
  } catch {
    // Fall through.
  }

  const balanced = findBalancedObject(repaired);
  if (!balanced) {
    const start = repaired.indexOf("{");
    if (start !== -1) {
      throw new AIServiceError(
        "invalid-response",
        "The provider returned a truncated JSON object.",
        { details: "unbalanced-json" },
      );
    }
    throw new AIServiceError("invalid-response", "The provider did not return a JSON object.");
  }

  try {
    return JSON.parse(balanced);
  } catch {
    throw new AIServiceError("invalid-response", "The provider returned malformed JSON.");
  }
}

export function parseWithSchema<T>(schema: z.ZodType<T>, raw: string, secrets: string[] = []): T {
  let json: unknown;
  try {
    json = extractJsonObject(raw);
  } catch (error) {
    if (error instanceof AIServiceError) {
      throw new AIServiceError(error.code, redactSecrets(error.message, secrets), { details: error.details });
    }
    const message = error instanceof Error ? error.message : "Invalid JSON";
    throw new AIServiceError("invalid-response", redactSecrets(message, secrets));
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path.join(".") || "response";
    const message =
      issue?.code === "invalid_type"
        ? `Missing or invalid required field "${path}".`
        : `Unexpected AI response shape at "${path}": ${issue?.message ?? "invalid"}`;
    throw new AIServiceError("invalid-response", redactSecrets(message, secrets), { details: path });
  }
  return result.data;
}

export const flexibleString = z.union([z.string(), z.number(), z.null()]).transform((value) => {
  if (value == null) return "";
  return String(value).trim();
});

export const stringArray = z
  .array(z.union([z.string(), z.number()]))
  .optional()
  .transform((value) => (value ?? []).map((item) => String(item).trim()).filter(Boolean));
