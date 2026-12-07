import { create } from "zustand";
import type { AppLanguage } from "@/lib/i18n";
import type { ThemePreference } from "@/lib/db/repositories/settings";

/** Kept local to avoid a runtime cycle: i18n imports this store. */
const direction = (language: AppLanguage): "rtl" | "ltr" => (language === "ar" ? "rtl" : "ltr");

const LS_LANGUAGE = "ars.language";
const LS_THEME = "ars.theme";

interface UIState {
  language: AppLanguage;
  theme: ThemePreference;
  resolvedTheme: "light" | "dark";
  loaded: boolean;
  sidebarOpen: boolean;
  setLanguage: (language: AppLanguage) => void;
  setTheme: (theme: ThemePreference) => void;
  setLoaded: (loaded: boolean) => void;
  setSidebarOpen: (open: boolean) => void;
  toggleTheme: () => void;
}

function systemTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function applyAppearance(language: AppLanguage, theme: ThemePreference): "light" | "dark" {
  const resolved = theme === "system" ? systemTheme() : theme;
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.lang = language;
  root.dir = direction(language);
  root.dataset.theme = resolved;
  return resolved;
}

function initialLanguage(): AppLanguage {
  const stored = localStorage.getItem(LS_LANGUAGE);
  return stored === "ar" ? "ar" : "en";
}

function initialTheme(): ThemePreference {
  const stored = localStorage.getItem(LS_THEME);
  return stored === "light" || stored === "system" || stored === "dark" ? stored : "dark";
}

const startLanguage = initialLanguage();
const startTheme = initialTheme();

export const useUIStore = create<UIState>((set, get) => ({
  language: startLanguage,
  theme: startTheme,
  resolvedTheme: startTheme === "system" ? systemTheme() : startTheme,
  loaded: false,
  sidebarOpen: false,
  setLanguage: (language) => {
    localStorage.setItem(LS_LANGUAGE, language);
    applyAppearance(language, get().theme);
    set({ language });
  },
  setTheme: (theme) => {
    localStorage.setItem(LS_THEME, theme);
    const resolvedTheme = applyAppearance(get().language, theme);
    set({ theme, resolvedTheme });
  },
  setLoaded: (loaded) => set({ loaded }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  toggleTheme: () => {
    const next = get().resolvedTheme === "dark" ? "light" : "dark";
    get().setTheme(next);
  },
}));

if (typeof window !== "undefined") {
  applyAppearance(startLanguage, startTheme);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    const state = useUIStore.getState();
    if (state.theme === "system") {
      useUIStore.setState({ resolvedTheme: applyAppearance(state.language, "system") });
    }
  });
}
