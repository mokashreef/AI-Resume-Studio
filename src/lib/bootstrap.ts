import { getDatabase } from "@/lib/db/client";
import { settingsRepository } from "@/lib/db/repositories/settings";
import { isAIConfigured } from "@/lib/ai/client";
import { useUIStore } from "@/lib/store/ui";
import { useProfileStore } from "@/lib/store/profile";
import { create } from "zustand";

interface AIStatusState {
  configured: boolean | null;
  refresh: () => Promise<void>;
}

export const useAIStatusStore = create<AIStatusState>((set) => ({
  configured: null,
  async refresh() {
    set({ configured: await isAIConfigured().catch(() => false) });
  },
}));

/**
 * One deterministic boot sequence: open SQLite, apply persisted appearance,
 * then hydrate the active profile before the router renders.
 */
export async function bootstrap(): Promise<void> {
  await getDatabase();
  const general = await settingsRepository.getGeneral();
  useUIStore.getState().setLanguage(general.language);
  useUIStore.getState().setTheme(general.theme);
  await useProfileStore.getState().load();
  await useAIStatusStore.getState().refresh();
}
