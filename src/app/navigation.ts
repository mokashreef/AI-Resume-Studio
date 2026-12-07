import type { TranslationKey } from "@/lib/i18n";
import {
  LayoutDashboard,
  UserRound,
  FileInput,
  Sparkles,
  ScanSearch,
  Files,
  BriefcaseBusiness,
  PenLine,
  LayoutTemplate,
  KeyRound,
  Settings2,
} from "lucide-react";

export interface NavItem {
  path: string;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ size?: number | string; className?: string; strokeWidth?: number }>;
  end?: boolean;
}

export interface NavGroup {
  key: TranslationKey;
  items: NavItem[];
}

export const navigation: NavGroup[] = [
  {
    key: "nav.workspace",
    items: [
      { path: "/", labelKey: "nav.dashboard", icon: LayoutDashboard, end: true },
      { path: "/profile", labelKey: "nav.profile", icon: UserRound },
      { path: "/import", labelKey: "nav.import", icon: FileInput },
    ],
  },
  {
    key: "nav.studio",
    items: [
      { path: "/create", labelKey: "nav.create", icon: Sparkles },
      { path: "/analyzer", labelKey: "nav.analyzer", icon: ScanSearch },
      { path: "/resumes", labelKey: "nav.resumes", icon: Files },
      { path: "/applications", labelKey: "nav.applications", icon: BriefcaseBusiness },
      { path: "/cover-letters", labelKey: "nav.coverLetters", icon: PenLine },
      { path: "/templates", labelKey: "nav.templates", icon: LayoutTemplate },
    ],
  },
  {
    key: "nav.system",
    items: [
      { path: "/settings/ai", labelKey: "nav.aiSettings", icon: KeyRound },
      { path: "/settings", labelKey: "nav.settings", icon: Settings2, end: true },
    ],
  },
];

export const routeTitles: Record<string, TranslationKey> = {
  "/": "nav.dashboard",
  "/profile": "nav.profile",
  "/import": "nav.import",
  "/create": "nav.create",
  "/analyzer": "nav.analyzer",
  "/resumes": "nav.resumes",
  "/applications": "nav.applications",
  "/cover-letters": "nav.coverLetters",
  "/templates": "nav.templates",
  "/settings/ai": "nav.aiSettings",
  "/settings": "nav.settings",
};
