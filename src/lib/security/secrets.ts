/**
 * Secret storage port.
 *
 * Desktop: keys live in the operating system credential vault (Windows
 * Credential Manager / macOS Keychain / Secret Service) via the Rust core.
 * Browser preview: only `sessionStorage` is available, and the UI warns that
 * the key is not persisted securely. Keys are never written to SQLite.
 */
import { isDesktop } from "../db/client";

const PREFIX = "ai-resume-studio:key:";

export const secretsArePersistent = (): boolean => isDesktop();

export async function setSecret(ref: string, secret: string): Promise<void> {
  if (isDesktop()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("secret_set", { key: ref, secret });
    return;
  }
  sessionStorage.setItem(PREFIX + ref, secret);
}

export async function getSecret(ref: string): Promise<string | null> {
  if (isDesktop()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<string | null>("secret_get", { key: ref });
  }
  return sessionStorage.getItem(PREFIX + ref);
}

export async function deleteSecret(ref: string): Promise<void> {
  if (isDesktop()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("secret_delete", { key: ref });
    return;
  }
  sessionStorage.removeItem(PREFIX + ref);
}

export async function hasSecret(ref: string): Promise<boolean> {
  return (await getSecret(ref)) !== null;
}

/** Remove API keys from any text before showing it to the user or logging it. */
export function redactSecrets(text: string, secrets: string[] = []): string {
  let result = text;
  for (const secret of secrets) {
    if (secret && secret.length > 6) {
      result = result.split(secret).join("[redacted]");
    }
  }
  return result
    .replace(/\b(sk-[A-Za-z0-9_-]{12,})\b/g, "[redacted]")
    .replace(/\b(AIza[0-9A-Za-z_-]{20,})\b/g, "[redacted]")
    .replace(/\b(sk-ant-[A-Za-z0-9_-]{12,})\b/g, "[redacted]");
}
