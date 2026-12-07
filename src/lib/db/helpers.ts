/** Stable, dependency-free id generation with a readable prefix. */
export function newId(prefix = ""): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return prefix ? `${prefix}_${random}` : random;
}

export const nowIso = (): string => new Date().toISOString();

export function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || !value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export const asString = (value: unknown): string => (value == null ? "" : String(value));
export const asNumber = (value: unknown): number => (value == null ? 0 : Number(value));
export const asBool = (value: unknown): boolean => Number(value) === 1;
export const asNullableNumber = (value: unknown): number | null =>
  value == null || value === "" ? null : Number(value);
