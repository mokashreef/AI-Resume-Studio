import { useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { Menu, Moon, Plus, Sun } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useUIStore } from "@/lib/store/ui";
import { useProfileStore } from "@/lib/store/profile";
import { settingsRepository } from "@/lib/db/repositories/settings";
import { routeTitles } from "@/app/navigation";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

export function Topbar() {
  const t = useT();
  const location = useLocation();
  const navigate = useNavigate();
  const { language, setLanguage, resolvedTheme, toggleTheme, setSidebarOpen } = useUIStore();
  const profile = useProfileStore((state) => state.profile);
  const [saving, setSaving] = useState(false);

  const path = location.pathname;
  const titleKey = routeTitles[path] ?? (path.startsWith("/resumes/") ? "editor.title" : "nav.dashboard");

  useEffect(() => {
    document.title = `${t(titleKey)} · AI Resume Studio`;
  }, [titleKey, t]);

  const persist = async (patch: { language?: "en" | "ar"; theme?: "light" | "dark" | "system" }) => {
    setSaving(true);
    try {
      const current = await settingsRepository.getGeneral();
      await settingsRepository.saveGeneral({ ...current, ...patch });
    } finally {
      setSaving(false);
    }
  };

  const initials = (profile?.personal.fullName || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <header className="sticky top-0 z-30 flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-[var(--color-line)] bg-[var(--color-canvas)]/85 px-4 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-ink-soft)] hover:bg-[var(--color-raised)] lg:hidden"
          onClick={() => setSidebarOpen(true)}
          aria-label="Open navigation"
        >
          <Menu size={17} />
        </button>
        <span className="hidden text-[10px] uppercase tracking-[0.16em] text-[var(--color-muted)] sm:inline">
          AI Resume Studio
        </span>
        <span className="hidden text-[var(--color-line-strong)] sm:inline">/</span>
        <span className="truncate text-[12.5px] font-medium text-[var(--color-ink)]">{t(titleKey)}</span>
      </div>

      <div className="flex items-center gap-1.5">
        <div className="hidden items-center rounded-lg border border-[var(--color-line)] p-0.5 sm:flex">
          {(["en", "ar"] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => {
                setLanguage(code);
                void persist({ language: code });
              }}
              className={cn(
                "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                language === code
                  ? "bg-[var(--color-raised)] text-[var(--color-ink)] shadow-sm"
                  : "text-[var(--color-muted)] hover:text-[var(--color-ink)]",
              )}
              aria-pressed={language === code}
            >
              {code === "en" ? "EN" : "ع"}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            toggleTheme();
            const next = useUIStore.getState().theme;
            void persist({ theme: next });
          }}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-ink-soft)] transition-colors hover:bg-[var(--color-raised)]"
          aria-label="Toggle theme"
        >
          {resolvedTheme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        <Button
          size="sm"
          variant="primary"
          icon={<Plus size={13} />}
          className="ms-1 hidden sm:inline-flex"
          onClick={() => navigate("/create")}
          disabled={saving}
        >
          {t("nav.create")}
        </Button>

        <div className="ms-1 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--color-line)] bg-[var(--color-accent-soft)] text-[10px] font-semibold text-[var(--color-accent)]">
          {initials || "—"}
        </div>
      </div>
    </header>
  );
}
