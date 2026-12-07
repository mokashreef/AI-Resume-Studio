import { useEffect, useState } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppErrorBoundary, AppShell, BootScreen } from "@/app/AppShell";
import { Toaster } from "@/components/ui/Misc";
import { bootstrap } from "@/lib/bootstrap";
import { useUIStore } from "@/lib/store/ui";
import { useT } from "@/lib/i18n";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { ProfilePage } from "@/features/profile/ProfilePage";
import { ImportPage } from "@/features/import/ImportPage";
import { CreateResumePage } from "@/features/generator/CreateResumePage";
import { AnalyzerPage } from "@/features/analyzer/AnalyzerPage";
import { ResumesPage } from "@/features/resumes/ResumesPage";
import { EditorPage } from "@/features/editor/EditorPage";
import { ApplicationsPage } from "@/features/applications/ApplicationsPage";
import { CoverLettersPage } from "@/features/coverLetters/CoverLettersPage";
import { TemplatesPage } from "@/features/templates/TemplatesPage";
import { AISettingsPage } from "@/features/settings/AISettingsPage";
import { GeneralSettingsPage } from "@/features/settings/GeneralSettingsPage";

function NotFound() {
  const t = useT();
  return (
    <div className="page flex min-h-[60vh] flex-col items-center justify-center text-center">
      <p className="serif-display text-[56px] text-[var(--color-line-strong)]">404</p>
      <p className="mt-2 text-[14px] font-medium text-[var(--color-ink)]">{t("common.noResults")}</p>
      <a href="#/" className="mt-4 text-[12px] text-[var(--color-accent)] underline underline-offset-2">
        {t("nav.dashboard")}
      </a>
    </div>
  );
}

export default function App() {
  const language = useUIStore((state) => state.language);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    bootstrap()
      .then(() => !cancelled && setReady(true))
      .catch((reason: unknown) => {
        console.error("Bootstrap failed", reason);
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not open the local database.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // Keep the document language in sync with the persisted store on every change.
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language]);

  if (error) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="card max-w-md p-6">
          <p className="eyebrow mb-2">Local database</p>
          <h1 className="serif-display text-[24px]">Could not open your studio</h1>
          <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--color-muted)]">{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-[var(--color-accent)] px-3 py-2 text-[12.5px] text-[var(--color-accent-ink)]"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!ready) return <BootScreen />;

  return (
    <AppErrorBoundary>
      <HashRouter>
        <Toaster />
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="/create" element={<CreateResumePage />} />
            <Route path="/analyzer" element={<AnalyzerPage />} />
            <Route path="/resumes" element={<ResumesPage />} />
            <Route path="/resumes/:id" element={<EditorPage />} />
            <Route path="/applications" element={<ApplicationsPage />} />
            <Route path="/cover-letters" element={<CoverLettersPage />} />
            <Route path="/templates" element={<TemplatesPage />} />
            <Route path="/settings/ai" element={<AISettingsPage />} />
            <Route path="/settings" element={<GeneralSettingsPage />} />
            <Route path="/dashboard" element={<Navigate to="/" replace />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </HashRouter>
    </AppErrorBoundary>
  );
}
