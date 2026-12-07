/**
 * Transport-agnostic SQLite access.
 *
 * In the packaged desktop app every query is executed by the Rust core through
 * `rusqlite` (see `src-tauri/src/db.rs`). When the Vite dev server runs in a
 * plain browser, we fall back to sql.js — a real SQLite build compiled to WASM —
 * so the same schema, SQL and repositories are exercised everywhere.
 */
import { MIGRATIONS, SCHEMA_SQL, SCHEMA_VERSION } from "./schema";

export type SqlValue = string | number | null;
export type SqlParams = SqlValue[];
export type SqlRow = Record<string, unknown>;

export interface Statement {
  sql: string;
  params?: SqlParams;
}

export interface SqlDatabase {
  select<T extends SqlRow = SqlRow>(sql: string, params?: SqlParams): Promise<T[]>;
  execute(sql: string, params?: SqlParams): Promise<number>;
  batch(statements: Statement[]): Promise<void>;
}

export const isDesktop = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let database: Promise<SqlDatabase> | null = null;

export function getDatabase(): Promise<SqlDatabase> {
  if (!database) {
    database = openDatabase().then(async (db) => {
      await applySchema(db);
      return db;
    });
  }
  return database;
}

/** Test hook: inject a database implementation (used by repository tests). */
export function __setDatabase(db: SqlDatabase | null): void {
  database = db ? Promise.resolve(db) : null;
}

async function applySchema(db: SqlDatabase): Promise<void> {
  const versionRows = await db.select<{ value: string }>(
    "SELECT value FROM meta WHERE key = 'schema_version'",
  ).catch(() => []);
  const current = Number(versionRows[0]?.value ?? 0);
  if (current >= SCHEMA_VERSION) return;

  const statements: Statement[] = [];
  if (current === 0) {
    statements.push(
      ...SCHEMA_SQL.split(";")
        .map((sql) => sql.trim())
        .filter(Boolean)
        .map((sql) => ({ sql })),
    );
  } else {
    for (const migration of MIGRATIONS) {
      if (migration.version <= current || migration.version > SCHEMA_VERSION) continue;
      statements.push(...migration.statements.map((sql) => ({ sql })));
    }
  }

  statements.push({
    sql: "INSERT INTO meta (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    params: [String(SCHEMA_VERSION)],
  });
  await db.batch(statements);
}

/* -------------------------------------------------------------------------- */
/* Desktop adapter (Rust / rusqlite)                                           */
/* -------------------------------------------------------------------------- */

class TauriDatabase implements SqlDatabase {
  private invokeFn: (<T>(cmd: string, args?: Record<string, unknown>) => Promise<T>) | null = null;

  private async invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
    if (!this.invokeFn) {
      const core = await import("@tauri-apps/api/core");
      this.invokeFn = core.invoke;
    }
    return this.invokeFn<T>(cmd, args);
  }

  async select<T extends SqlRow = SqlRow>(sql: string, params: SqlParams = []): Promise<T[]> {
    return this.invoke<T[]>("db_select", { sql, params: normalize(params) });
  }

  async execute(sql: string, params: SqlParams = []): Promise<number> {
    return this.invoke<number>("db_execute", { sql, params: normalize(params) });
  }

  async batch(statements: Statement[]): Promise<void> {
    await this.invoke("db_batch", {
      statements: statements.map((s) => ({ sql: s.sql, params: normalize(s.params ?? []) })),
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Browser adapter (sql.js + IndexedDB)                                        */
/* -------------------------------------------------------------------------- */

interface SqlJsDatabase {
  exec(sql: string, params?: SqlValue[]): Array<{ columns: string[]; values: unknown[][] }>;
  run(sql: string, params?: SqlValue[]): void;
  export(): Uint8Array;
  close(): void;
}

const IDB_NAME = "ai-resume-studio";
const IDB_STORE = "sqlite";
const IDB_KEY = "database";

async function idbGet(): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(IDB_STORE);
    request.onerror = () => resolve(null);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        resolve(null);
        return;
      }
      const tx = db.transaction(IDB_STORE, "readonly");
      const get = tx.objectStore(IDB_STORE).get(IDB_KEY);
      get.onsuccess = () => resolve((get.result as Uint8Array | undefined) ?? null);
      get.onerror = () => resolve(null);
    };
  });
}

async function idbSet(bytes: Uint8Array): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(IDB_STORE);
    request.onerror = () => resolve();
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    };
  });
}

class BrowserDatabase implements SqlDatabase {
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly db: SqlJsDatabase) {}

  async select<T extends SqlRow = SqlRow>(sql: string, params: SqlParams = []): Promise<T[]> {
    const result = this.db.exec(sql, params);
    if (!result.length) return [];
    const { columns, values } = result[0]!;
    return values.map((row) => {
      const record: SqlRow = {};
      columns.forEach((column, index) => {
        record[column] = row[index];
      });
      return record as T;
    });
  }

  async execute(sql: string, params: SqlParams = []): Promise<number> {
    this.db.run(sql, params);
    this.persist();
    const changes = this.db.exec("SELECT changes() AS count");
    return Number(changes[0]?.values[0]?.[0] ?? 0);
  }

  async batch(statements: Statement[]): Promise<void> {
    this.db.run("BEGIN");
    try {
      for (const statement of statements) {
        this.db.run(statement.sql, statement.params ?? []);
      }
      this.db.run("COMMIT");
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
    this.persist();
  }

  private persist(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      void idbSet(this.db.export());
    }, 250);
  }
}

async function openDatabase(): Promise<SqlDatabase> {
  if (isDesktop()) return new TauriDatabase();

  const [{ default: initSqlJs }, wasmModule, saved] = await Promise.all([
    import("sql.js"),
    import("sql.js/dist/sql-wasm.wasm?url"),
    idbGet(),
  ]);
  const SQL = await initSqlJs({ locateFile: () => wasmModule.default });
  const instance = saved ? new SQL.Database(saved) : new SQL.Database();
  return new BrowserDatabase(instance as unknown as SqlJsDatabase);
}

function normalize(params: SqlParams): SqlValue[] {
  return params.map((value) => (value === undefined ? null : value));
}

/* -------------------------------------------------------------------------- */
/* Small helpers                                                               */
/* -------------------------------------------------------------------------- */

export async function queryOne<T extends SqlRow = SqlRow>(
  sql: string,
  params: SqlParams = [],
): Promise<T | null> {
  const db = await getDatabase();
  const rows = await db.select<T>(sql, params);
  return rows[0] ?? null;
}

export async function currentSchemaVersion(): Promise<number> {
  const row = await queryOne<{ value: string }>("SELECT value FROM meta WHERE key = 'schema_version'");
  return Number(row?.value ?? 0);
}
