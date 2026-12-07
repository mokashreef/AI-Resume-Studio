import type { SqlRow } from "./client";
import { getDatabase } from "./client";
import { aiProviderRepository } from "./repositories/aiProviders";
import { deleteSecret } from "@/lib/security/secrets";
import { clearProviderDiagnostics } from "@/lib/ai/diagnostics";

export const BACKUP_VERSION = 2;

interface BackupFile {
  app: "AI Resume Studio";
  version: number;
  exportedAt: string;
  tables: Record<string, SqlRow[]>;
}

/** Tables in dependency-safe insert order. */
const TABLES = [
  "meta",
  "profiles",
  "experiences",
  "education",
  "certifications",
  "skills",
  "projects",
  "languages",
  "resumes",
  "applications",
  "cover_letters",
  "ai_providers",
  "activity",
  "settings",
] as const;

/** Reverse order for deletion (children first). */
const DELETE_ORDER = [...TABLES].reverse();

export async function exportBackup(): Promise<string> {
  const db = await getDatabase();
  const tables: Record<string, SqlRow[]> = {};
  for (const table of TABLES) {
    tables[table] = await db.select(`SELECT * FROM ${table}`);
  }
  const payload: BackupFile = {
    app: "AI Resume Studio",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    tables,
  };
  return JSON.stringify(payload, null, 2);
}

function isBackup(value: unknown): value is BackupFile {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<BackupFile>;
  return (
    candidate.app === "AI Resume Studio" &&
    typeof candidate.version === "number" &&
    Boolean(candidate.tables) &&
    typeof candidate.tables === "object"
  );
}

export async function restoreBackup(raw: string): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("INVALID_BACKUP");
  }
  if (!isBackup(parsed)) throw new Error("INVALID_BACKUP");
  if (parsed.version > BACKUP_VERSION) throw new Error("UNSUPPORTED_BACKUP_VERSION");

  const db = await getDatabase();

  // Column identifiers come from the backup file, so they must be checked
  // against the live schema before they are interpolated into SQL. Values are
  // always bound as parameters.
  const allowedColumns: Record<string, Set<string>> = {};
  for (const table of TABLES) {
    const info = await db
      .select<{ name: string }>(`PRAGMA table_info(${table})`)
      .catch(() => []);
    allowedColumns[table] = new Set(info.map((column) => column.name));
  }

  const statements: Array<{ sql: string; params: Array<string | number | null> }> = [];
  for (const table of DELETE_ORDER) {
    statements.push({ sql: `DELETE FROM ${table}`, params: [] });
  }

  for (const table of TABLES) {
    const rows = parsed.tables[table];
    if (!Array.isArray(rows)) continue;
    const schema = allowedColumns[table] ?? new Set<string>();
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const columns = Object.keys(row).filter(
        (column) => /^[a-z_][a-z0-9_]*$/i.test(column) && schema.has(column),
      );
      if (!columns.length) continue;
      statements.push({
        sql: `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
        params: columns.map((column) => {
          const value = row[column];
          if (value == null) return null;
          if (typeof value === "number") return value;
          if (typeof value === "boolean") return value ? 1 : 0;
          return String(value);
        }),
      });
    }
  }

  await db.batch(statements);
}

/** Delete every row and every stored provider key, then seed a clean profile. */
export async function deleteAllData(): Promise<void> {
  const providers = await aiProviderRepository.list().catch(() => []);
  await Promise.all(providers.map((provider) => deleteSecret(provider.secretRef).catch(() => undefined)));
  clearProviderDiagnostics();

  const db = await getDatabase();
  await db.batch(DELETE_ORDER.map((table) => ({ sql: `DELETE FROM ${table}` })));

  const { profileRepository } = await import("./repositories/profiles");
  await profileRepository.create();
}
