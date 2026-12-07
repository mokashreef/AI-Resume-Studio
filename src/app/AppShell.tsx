import { Component, type ReactNode } from "react";
import { Outlet } from "react-router-dom";
import { Sidebar, BrandMark } from "./Sidebar";
import { Topbar } from "./Topbar";
import { useUIStore } from "@/lib/store/ui";
import { X } from "lucide-react";
import { useT } from "@/lib/i18n";

export function AppShell() {
  const sidebarOpen = useUIStore((state) => state.sidebarOpen);
  const setSidebarOpen = useUIStore((state) => state.setSidebarOpen);
  const t = useT();

  return (
    <div className="flex h-full overflow-hidden bg-[var(--color-canvas)]">
      <div className="hidden h-full lg:block">
        <Sidebar />
      </div>

      {sidebarOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-black/55 backdrop-blur-[1px] animate-[fade_0.15s_ease-out]"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative h-full w-[236px] animate-[slide_0.2s_ease-out] shadow-2xl">
            <Sidebar onNavigate={() => setSidebarOpen(false)} />
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute end-2 top-2 flex h-7 w-7 items-center justify-center rounded-md text-[var(--color-rail-muted)] hover:bg-[var(--color-rail-soft)]"
              aria-label={t("common.close")}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex h-full min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="flex-1 overflow-y-auto scroll-thin">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function BootScreen({ message }: { message?: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-[var(--color-canvas)]">
      <div className="animate-[rise_0.5s_ease-out] rounded-2xl shadow-[var(--shadow-pop)]">
        <div className="rounded-2xl bg-[var(--color-rail)] p-1">
          <BrandMark size={46} />
        </div>
      </div>
      <div className="text-center">
        <p className="serif-display text-[22px] text-[var(--color-ink)]">AI Resume Studio</p>
        <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-[var(--color-muted)]">
          {message ?? "Opening your local studio"}
        </p>
      </div>
    </div>
  );
}

interface BoundaryState {
  error: Error | null;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Keep diagnostics local; no telemetry is sent anywhere.
    console.error("Unhandled application error", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full items-center justify-center bg-[var(--color-canvas)] p-6">
        <div className="card max-w-md p-6">
          <p className="eyebrow mb-2">Unexpected error</p>
          <h1 className="serif-display text-[26px] text-[var(--color-ink)]">The studio hit a snag.</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-[var(--color-muted)]">
            Your local data is safe. Reload to continue, and check the developer console for details if the
            problem persists.
          </p>
          <pre className="mt-3 max-h-24 overflow-auto rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-2 text-[11px] text-[var(--color-danger)]">
            {this.state.error.message}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-[var(--color-accent)] px-3.5 py-2 text-[13px] font-medium text-[var(--color-accent-ink)]"
          >
            Reload application
          </button>
        </div>
      </div>
    );
  }
}
