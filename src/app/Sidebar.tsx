import { NavLink } from "react-router-dom";
import { navigation } from "@/app/navigation";
import { useT } from "@/lib/i18n";
import { useUIStore } from "@/lib/store/ui";
import { useAIStatusStore } from "@/lib/bootstrap";
import { cn } from "@/lib/utils";
import { ArrowUpRight, KeyRound, Sparkles } from "lucide-react";

export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className="shrink-0">
      <rect x="6" y="6" width="88" height="88" rx="20" fill="var(--color-rail-soft)" />
      <rect x="23" y="17" width="49" height="63" rx="8" fill="var(--color-rail-ink)" />
      <rect x="31" y="31" width="16" height="4.4" rx="2.2" fill="var(--color-rail)" opacity="0.9" />
      <rect x="31" y="43" width="27" height="4" rx="2" fill="var(--color-rail)" opacity="0.36" />
      <rect x="31" y="54" width="20" height="4" rx="2" fill="var(--color-rail)" opacity="0.36" />
      <rect x="31" y="66" width="11" height="3.4" rx="1.7" fill="var(--color-copper)" />
      <circle cx="66" cy="67" r="12" fill="#62d0ac" />
      <path
        d="M60.8 67.5 L64.6 71.3 L71.4 62.7"
        fill="none"
        stroke="var(--color-rail)"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT();
  const configured = useAIStatusStore((state) => state.configured);
  const setSidebarOpen = useUIStore((state) => state.setSidebarOpen);

  return (
    <aside className="flex h-full w-[236px] shrink-0 flex-col bg-[var(--color-rail)] text-[var(--color-rail-ink)]">
      <div className="flex items-center gap-2.5 px-5 pb-5 pt-5">
        <BrandMark />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold leading-tight tracking-[-0.01em]">AI Resume Studio</p>
          <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--color-rail-muted)]">{t("nav.studio")}</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto scroll-thin px-3 pb-4">
        {navigation.map((group) => (
          <div key={group.key} className="mb-4">
            <p className="mb-1.5 px-2 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-[var(--color-rail-muted)]/80">
              {t(group.key)}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.end}
                    onClick={() => {
                      onNavigate?.();
                      setSidebarOpen(false);
                    }}
                    className={({ isActive }) => cn("rail-link", isActive && "font-medium")}
                  >
                    <span className="flex h-[26px] w-[26px] items-center justify-center rounded-md">
                      <Icon size={15} strokeWidth={1.8} />
                    </span>
                    <span className="truncate">{t(item.labelKey)}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-[var(--color-rail-line)] p-3">
        <NavLink
          to="/settings/ai"
          onClick={() => {
            onNavigate?.();
            setSidebarOpen(false);
          }}
          className="block rounded-xl border border-[var(--color-rail-line)] bg-[var(--color-rail-soft)] p-3 transition-colors hover:border-[var(--color-copper)]/40"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-medium">
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  configured
                    ? "bg-[#62d0ac] shadow-[0_0_0_3px_rgba(98,208,172,0.15)]"
                    : "bg-[var(--color-rail-muted)]",
                )}
              />
              {configured ? "AI ready" : "Local mode"}
            </span>
            <ArrowUpRight size={13} className="text-[var(--color-rail-muted)]" />
          </div>
          <p className="mt-1 text-[10.5px] leading-snug text-[var(--color-rail-muted)]">
            {configured ? "Bring-your-own-key provider connected." : "Full studio works offline."}
          </p>
          <div className="mt-2 flex items-center gap-1 text-[10px] text-[var(--color-rail-muted)]">
            {configured ? <Sparkles size={11} /> : <KeyRound size={11} />}
            {configured ? "AI configured" : "Connect a provider"}
          </div>
        </NavLink>
        <p className="mt-2.5 px-1 text-[9.5px] tracking-wide text-[var(--color-rail-muted)]/70">v1.0.0 · MIT</p>
      </div>
    </aside>
  );
}
