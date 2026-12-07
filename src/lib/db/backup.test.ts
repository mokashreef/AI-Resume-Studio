import { beforeEach, describe, expect, it } from "vitest";
import { __setDatabase, type SqlDatabase, type SqlParams, type SqlRow, type Statement } from "@/lib/db/client";
import { BACKUP_VERSION, exportBackup, restoreBackup } from "@/lib/db/backup";

class MockDatabase implements SqlDatabase {
  statements: Statement[] = [];
  rows: Record<string, SqlRow[]> = {};

  async select<T extends SqlRow>(sql: string, _params?: SqlParams): Promise<T[]> {
    const match = /FROM\s+"?(\w+)"?/i.exec(sql);
    const table = match?.[1] ?? "";
    return (this.rows[table] ?? []) as T[];
  }

  async execute(): Promise<number> {
    return 0;
  }

  async batch(statements: Statement[]): Promise<void> {
    this.statements.push(...statements);
  }
}

describe("backup", () => {
  beforeEach(() => {
    const db = new MockDatabase();
    __setDatabase(db);
  });

  it("exports an app-scoped backup with versioned tables", async () => {
    const raw = await exportBackup();
    const payload = JSON.parse(raw) as { app: string; version: number; tables: Record<string, SqlRow[]> };
    expect(payload.app).toBe("AI Resume Studio");
    expect(payload.version).toBe(BACKUP_VERSION);
    expect(Object.keys(payload.tables).sort()).toEqual([
      "activity",
      "ai_providers",
      "applications",
      "certifications",
      "cover_letters",
      "education",
      "experiences",
      "languages",
      "meta",
      "profiles",
      "projects",
      "resumes",
      "settings",
      "skills",
    ]);
  });

  it("rejects malformed backup files with the localized error code", async () => {
    await expect(restoreBackup("not json")).rejects.toThrow("INVALID_BACKUP");
    await expect(restoreBackup(JSON.stringify({ hello: "world" }))).rejects.toThrow("INVALID_BACKUP");
  });

  it("rejects backups from a newer schema version", async () => {
    await expect(
      restoreBackup(
        JSON.stringify({
          app: "AI Resume Studio",
          version: BACKUP_VERSION + 1,
          exportedAt: new Date().toISOString(),
          tables: {},
        }),
      ),
    ).rejects.toThrow("UNSUPPORTED_BACKUP_VERSION");
  });

  it("drops columns that are not part of the live schema", async () => {
    class ColumnAwareDatabase extends MockDatabase {
      override async select<T extends SqlRow>(sql: string): Promise<T[]> {
        if (sql.startsWith("PRAGMA table_info(profiles)")) {
          return [{ name: "id" }, { name: "full_name" }] as unknown as T[];
        }
        if (sql.startsWith("PRAGMA table_info(")) return [];
        return super.select<T>(sql);
      }
    }
    const db = new ColumnAwareDatabase();
    __setDatabase(db);
    await restoreBackup(
      JSON.stringify({
        app: "AI Resume Studio",
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        tables: {
          profiles: [
            { id: "p1", full_name: "Sara", "x) VALUES (1); DROP TABLE profiles; --": "boom" },
          ],
        },
      }),
    );
    const inserts = db.statements.filter((statement) => statement.sql.startsWith("INSERT INTO"));
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.sql).toBe("INSERT INTO profiles (id, full_name) VALUES (?, ?)");
    expect(inserts[0]?.params).toEqual(["p1", "Sara"]);
  });

  it("builds dependency-safe delete and insert statements", async () => {
    const db = new MockDatabase();
    __setDatabase(db);
    await restoreBackup(
      JSON.stringify({
        app: "AI Resume Studio",
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        tables: { profiles: [], resumes: [], settings: [] },
      }),
    );

    const deleteStatements = db.statements.filter((statement) => statement.sql.startsWith("DELETE FROM"));
    const insertStatements = db.statements.filter((statement) => statement.sql.startsWith("INSERT INTO"));
    expect(deleteStatements.map((statement) => statement.sql).sort()).toEqual([
      "DELETE FROM activity",
      "DELETE FROM ai_providers",
      "DELETE FROM applications",
      "DELETE FROM certifications",
      "DELETE FROM cover_letters",
      "DELETE FROM education",
      "DELETE FROM experiences",
      "DELETE FROM languages",
      "DELETE FROM meta",
      "DELETE FROM profiles",
      "DELETE FROM projects",
      "DELETE FROM resumes",
      "DELETE FROM settings",
      "DELETE FROM skills",
    ]);
    expect(insertStatements).toEqual([]);
  });
});
