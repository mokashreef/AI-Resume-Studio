import type { AISettings } from "@/types/ai";
import type { ResumeLanguage } from "@/types/resume";
import { getDatabase } from "../client";

export type ThemePreference = "light" | "dark" | "system";

export interface GeneralSettings {
  theme: ThemePreference;
  language: "en" | "ar";
  defaultDocumentLanguage: ResumeLanguage;
  onboardingComplete: boolean;
  updateCheck: boolean;
  lastBackupAt: string | null;
}

export const defaultGeneralSettings: GeneralSettings = {
  theme: "dark",
  language: "en",
  defaultDocumentLanguage: "en",
  onboardingComplete: false,
  updateCheck: false,
  lastBackupAt: null,
};

export const defaultAISettings: AISettings = {
  providerId: null,
  taskProviders: {},
  taskModels: {},
  fallbackEnabled: false,
  language: "en",
  defaultTemperature: 0.4,
  defaultMaxTokens: 3000,
  sendProfileDataConsent: false,
  requestTimeoutMs: 90_000,
};

/**
 * Settings are stored as JSON and merged shallowly. Older backups do not have
 * the routing fields, so normalize before the UI or the router consumes them.
 */
export function normalizeAISettings(settings: AISettings): AISettings {
  return {
    ...defaultAISettings,
    ...settings,
    taskProviders: settings.taskProviders ?? {},
    taskModels: settings.taskModels ?? {},
    fallbackEnabled: Boolean(settings.fallbackEnabled),
  };
}

const GENERAL_KEY = "general";
const AI_KEY = "ai";

async function readSetting<T>(key: string, fallback: T): Promise<T> {
  const db = await getDatabase();
  const rows = await db.select<{ value: string }>("SELECT value FROM settings WHERE key = ?", [key]);
  if (!rows[0]) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(rows[0].value) as T) };
  } catch {
    return fallback;
  }
}

async function writeSetting(key: string, value: unknown): Promise<void> {
  const db = await getDatabase();
  await db.execute(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [key, JSON.stringify(value)],
  );
}

export const settingsRepository = {
  getGeneral: () => readSetting<GeneralSettings>(GENERAL_KEY, defaultGeneralSettings),
  saveGeneral: async (settings: GeneralSettings) => writeSetting(GENERAL_KEY, settings),
  async getAI(): Promise<AISettings> {
    return normalizeAISettings(await readSetting<AISettings>(AI_KEY, defaultAISettings));
  },
  saveAI: async (settings: AISettings) => writeSetting(AI_KEY, normalizeAISettings(settings)),
  async getRaw(key: string): Promise<string | null> {
    const db = await getDatabase();
    const rows = await db.select<{ value: string }>("SELECT value FROM settings WHERE key = ?", [key]);
    return rows[0]?.value ?? null;
  },
  async setRaw(key: string, value: string): Promise<void> {
    const db = await getDatabase();
    await db.execute(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [key, value],
    );
  },
};
