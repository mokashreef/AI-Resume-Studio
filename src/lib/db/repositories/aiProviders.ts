import type { AIProvider, ProviderKind } from "@/types/ai";
import { getDatabase, queryOne } from "../client";
import { asBool, asNumber, asString, newId, nowIso } from "../helpers";
import { deleteSecret, hasSecret, setSecret } from "@/lib/security/secrets";

function mapProvider(row: Record<string, unknown>, hasKey: boolean): AIProvider {
  return {
    id: asString(row.id),
    name: asString(row.name),
    kind: asString(row.kind) as ProviderKind,
    baseUrl: asString(row.base_url),
    model: asString(row.model),
    secretRef: asString(row.secret_ref),
    hasKey,
    temperature: asNumber(row.temperature),
    maxTokens: asNumber(row.max_tokens),
    isDefault: asBool(row.is_default),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

export interface ProviderInput {
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
  /** Only provided when the user adds or replaces a key. */
  apiKey?: string;
  isDefault?: boolean;
}

export class AIProviderRepository {
  async list(): Promise<AIProvider[]> {
    const db = await getDatabase();
    const rows = await db.select("SELECT * FROM ai_providers ORDER BY is_default DESC, created_at ASC");
    return Promise.all(rows.map(async (row) => mapProvider(row, await hasSecret(asString(row.secret_ref)))));
  }

  async get(id: string): Promise<AIProvider | null> {
    const row = await queryOne("SELECT * FROM ai_providers WHERE id = ?", [id]);
    if (!row) return null;
    return mapProvider(row, await hasSecret(asString(row.secret_ref)));
  }

  async getDefault(): Promise<AIProvider | null> {
    const row = await queryOne("SELECT * FROM ai_providers ORDER BY is_default DESC, created_at ASC LIMIT 1");
    if (!row) return null;
    return mapProvider(row, await hasSecret(asString(row.secret_ref)));
  }

  async create(input: ProviderInput): Promise<AIProvider> {
    const db = await getDatabase();
    const now = nowIso();
    const id = newId("prov");
    const secretRef = `provider-${id}`;
    const count = await queryOne<{ count: number }>("SELECT COUNT(*) AS count FROM ai_providers");
    const isDefault = input.isDefault ?? (count?.count ?? 0) === 0;
    await db.execute(
      `INSERT INTO ai_providers (id, name, kind, base_url, model, secret_ref, temperature, max_tokens, is_default,
        created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.name,
        input.kind,
        input.baseUrl,
        input.model,
        secretRef,
        input.temperature,
        input.maxTokens,
        isDefault ? 1 : 0,
        now,
        now,
      ],
    );
    if (input.apiKey) await setSecret(secretRef, input.apiKey);
    if (isDefault) await this.setDefault(id);
    const created = await this.get(id);
    if (!created) throw new Error("Provider could not be created");
    return created;
  }

  async update(id: string, input: ProviderInput): Promise<AIProvider> {
    const db = await getDatabase();
    const existing = await this.get(id);
    if (!existing) throw new Error("Provider not found");
    await db.execute(
      `UPDATE ai_providers SET name = ?, kind = ?, base_url = ?, model = ?, temperature = ?, max_tokens = ?,
        updated_at = ? WHERE id = ?`,
      [
        input.name,
        input.kind,
        input.baseUrl,
        input.model,
        input.temperature,
        input.maxTokens,
        nowIso(),
        id,
      ],
    );
    if (input.apiKey) await setSecret(existing.secretRef, input.apiKey);
    if (input.isDefault) await this.setDefault(id);
    const updated = await this.get(id);
    if (!updated) throw new Error("Provider could not be loaded");
    return updated;
  }

  async setDefault(id: string): Promise<void> {
    const db = await getDatabase();
    await db.batch([
      { sql: "UPDATE ai_providers SET is_default = 0" },
      { sql: "UPDATE ai_providers SET is_default = 1 WHERE id = ?", params: [id] },
    ]);
  }

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    const existing = await this.get(id);
    await db.execute("DELETE FROM ai_providers WHERE id = ?", [id]);
    if (existing) await deleteSecret(existing.secretRef);
  }
}

export const aiProviderRepository = new AIProviderRepository();
