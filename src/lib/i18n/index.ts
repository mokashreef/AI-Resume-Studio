import { useMemo } from "react";
import { useUIStore } from "@/lib/store/ui";
import { en, type TranslationKey } from "./en";
import { ar } from "./ar";

export type AppLanguage = "en" | "ar";

const dictionaries = { en, ar } as const;

export type TranslateVars = Record<string, string | number>;

export function translate(
  language: AppLanguage,
  key: TranslationKey,
  vars?: TranslateVars,
): string {
  const dict = dictionaries[language];
  let text: string = dict[key] ?? en[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

export function useT() {
  const language = useUIStore((state) => state.language);
  return useMemo(
    () => (key: TranslationKey, vars?: TranslateVars) => translate(language, key, vars),
    [language],
  );
}

export const isRtl = (language: AppLanguage): boolean => language === "ar";
export const direction = (language: AppLanguage): "rtl" | "ltr" => (isRtl(language) ? "rtl" : "ltr");
export const intlLocale = (language: AppLanguage): string => (language === "ar" ? "ar-u-nu-latn" : "en");

export { en, ar };
export type { TranslationKey };
