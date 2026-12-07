/**
 * Provider diagnostics are informational and live in localStorage only.
 * They are cleared by "Delete all local data" so provider names, endpoints and
 * error messages do not survive a full reset.
 */
export const PROVIDER_DIAGNOSTICS_KEY = "ai-provider-diagnostics";

export function clearProviderDiagnostics(): void {
  try {
    localStorage.removeItem(PROVIDER_DIAGNOSTICS_KEY);
  } catch {
    // Storage can be unavailable in locked-down browsers; nothing to clear.
  }
}
