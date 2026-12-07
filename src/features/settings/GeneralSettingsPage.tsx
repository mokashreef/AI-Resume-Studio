import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  AlertTriangle,
  Database,
  Download,
  HardDrive,
  Info,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  ShieldCheck,
  Sun,
  Upload,
} from "lucide-react";
import type { GeneralSettings, ThemePreference } from "@/lib/db/repositories/settings";
import { settingsRepository } from "@/lib/db/repositories/settings";
import { exportBackup, restoreBackup, deleteAllData } from "@/lib/db/backup";
import { profileRepository } from "@/lib/db/repositories/profiles";
import { resumeRepository } from "@/lib/db/repositories/resumes";
import { applicationRepository, coverLetterRepository } from "@/lib/db/repositories/applications";
import { saveTextFile } from "@/lib/documents/export";
import type { ResumeLanguage } from "@/types/resume";
import type { AppLanguage } from "@/lib/i18n";
import { useT } from "@/lib/i18n";
import { useAsyncData } from "@/lib/hooks";
import { useUIStore } from "@/lib/store/ui";
import { useProfileStore } from "@/lib/store/profile";
import { useAIStatusStore } from "@/lib/bootstrap";
import { toast } from "@/lib/store/toasts";
import { formatDate } from "@/lib/utils";
import { PageHeader, Badge, Segmented } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import packageJson from "../../../package.json";

interface RecordCounts {
  profiles: number;
  resumes: number;
  applications: number;
  letters: number;
}

export function GeneralSettingsPage() {
  const t = useT();
  const language = useUIStore((state) => state.language);
  const setLanguage = useUIStore((state) => state.setLanguage);
  const setTheme = useUIStore((state) => state.setTheme);
  const refreshAI = useAIStatusStore((state) => state.refresh);

  const { data, loading, reload } = useAsyncData(async () => {
    const [general, profiles, resumes, applications, letters] = await Promise.all([
      settingsRepository.getGeneral(),
      profileRepository.count(),
      resumeRepository.count(),
      applicationRepository.list(),
      coverLetterRepository.list(),
    ]);
    return {
      general,
      counts: {
        profiles,
        resumes,
        applications: applications.length,
        letters: letters.length,
      } satisfies RecordCounts,
    };
  }, []);

  const [general, setGeneral] = useState<GeneralSettings | null>(null);
  const [busy, setBusy] = useState<"backup" | "restore" | "delete" | null>(null);
  const [pendingRestore, setPendingRestore] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (data?.general) setGeneral(data.general);
  }, [data?.general]);

  const counts = data?.counts;
  const lastBackup = general?.lastBackupAt ? formatDate(general.lastBackupAt, language) : t("settings.never");

  const update = async (patch: Partial<GeneralSettings>) => {
    if (!general) return;
    const next = { ...general, ...patch };
    setGeneral(next);
    if (patch.theme) setTheme(patch.theme);
    if (patch.language) setLanguage(patch.language as AppLanguage);
    try {
      await settingsRepository.saveGeneral(next);
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    }
  };

  const handleBackup = async () => {
    setBusy("backup");
    try {
      const raw = await exportBackup();
      const stamp = new Date().toISOString().slice(0, 10);
      const path = await saveTextFile(raw, `ai-resume-studio-backup-${stamp}`, "json");
      if (path === null) return;
      if (general) {
        const next = { ...general, lastBackupAt: new Date().toISOString() };
        setGeneral(next);
        await settingsRepository.saveGeneral(next);
      }
      toast.success(t("settings.backupDone"), t("settings.backupIncludesKeys"));
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    } finally {
      setBusy(null);
    }
  };

  const pickRestoreFile = () => fileInputRef.current?.click();

  const readRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const raw = await file.text();
      setPendingRestore(raw);
    } catch (reason) {
      toast.error(t("settings.invalidBackup"), reason instanceof Error ? reason.message : undefined);
    }
  };

  const applyRestoredSettings = async () => {
    const restored = await settingsRepository.getGeneral();
    setGeneral(restored);
    setLanguage(restored.language);
    setTheme(restored.theme);
    await useProfileStore.getState().load();
    await refreshAI();
    reload();
  };

  const confirmRestore = async () => {
    if (!pendingRestore) return;
    setBusy("restore");
    try {
      await restoreBackup(pendingRestore);
      await applyRestoredSettings();
      toast.success(t("settings.restored"));
      setPendingRestore(null);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "";
      const invalid =
        message === "INVALID_BACKUP" || message === "UNSUPPORTED_BACKUP_VERSION";
      toast.error(
        invalid ? t("settings.invalidBackup") : t("common.error"),
        invalid ? undefined : message,
      );
      setPendingRestore(null);
    } finally {
      setBusy(null);
    }
  };

  const confirmDeleteAll = async () => {
    if (deleteText.trim() !== "DELETE") return;
    setBusy("delete");
    try {
      await deleteAllData();
      await applyRestoredSettings();
      toast.success(t("settings.deleted"));
      setDeleteOpen(false);
      setDeleteText("");
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page">
      <PageHeader eyebrow={t("nav.settings")} title={t("settings.title")} description={t("settings.subtitle")} />

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <section className="card p-5">
            <div className="mb-4 flex items-center gap-2">
              <Palette size={15} className="text-[var(--color-accent)]" />
              <h2 className="text-[13px] font-semibold text-[var(--color-ink)]">{t("settings.appearance")}</h2>
            </div>

            <div className="space-y-4">
              <Field label={t("settings.theme")}>
                <Segmented<ThemePreference>
                  value={general?.theme ?? "dark"}
                  onChange={(theme) => void update({ theme })}
                  options={[
                    { value: "light", label: <span className="inline-flex items-center gap-1.5"><Sun size={12} />{t("settings.themeLight")}</span> },
                    { value: "dark", label: <span className="inline-flex items-center gap-1.5"><Moon size={12} />{t("settings.themeDark")}</span> },
                    { value: "system", label: <span className="inline-flex items-center gap-1.5"><Monitor size={12} />{t("settings.themeSystem")}</span> },
                  ]}
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("settings.language")}>
                  <Select
                    value={general?.language ?? "en"}
                    onChange={(event) => void update({ language: event.target.value as AppLanguage })}
                  >
                    <option value="en">{t("common.english")}</option>
                    <option value="ar">{t("common.arabic")}</option>
                  </Select>
                </Field>
                <Field label={t("settings.documentLanguage")} hint={t("settings.documentLanguageHint")}>
                  <Select
                    value={general?.defaultDocumentLanguage ?? "en"}
                    onChange={(event) =>
                      void update({ defaultDocumentLanguage: event.target.value as ResumeLanguage })
                    }
                  >
                    <option value="en">{t("common.english")}</option>
                    <option value="ar">{t("common.arabic")}</option>
                  </Select>
                </Field>
              </div>
            </div>
          </section>

          <section className="card p-5">
            <div className="mb-1 flex items-center gap-2">
              <Database size={15} className="text-[var(--color-accent)]" />
              <h2 className="text-[13px] font-semibold text-[var(--color-ink)]">{t("settings.data")}</h2>
            </div>
            <p className="mb-4 text-[11.5px] leading-relaxed text-[var(--color-muted)]">{t("settings.dataLocation")}</p>

            <div className="divide-y divide-[var(--color-line)]">
              <div className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-medium text-[var(--color-ink)]">{t("settings.backup")}</p>
                  <p className="mt-0.5 max-w-lg text-[11px] leading-relaxed text-[var(--color-muted)]">
                    {t("settings.backupHint")}
                  </p>
                  <p className="mt-1 text-[10.5px] text-[var(--color-muted)]">
                    {t("settings.lastBackup", { date: lastBackup })}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Download size={13} />}
                  loading={busy === "backup"}
                  onClick={() => void handleBackup()}
                >
                  {t("settings.exportBackup")}
                </Button>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-medium text-[var(--color-ink)]">{t("settings.restore")}</p>
                  <p className="mt-0.5 max-w-lg text-[11px] leading-relaxed text-[var(--color-muted)]">
                    {t("settings.restoreHint")}
                  </p>
                  <p className="mt-1 text-[10.5px] text-[var(--color-muted)]">{t("settings.backupIncludesKeys")}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Upload size={13} />}
                  disabled={busy !== null}
                  onClick={pickRestoreFile}
                >
                  {t("settings.restore")}
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    void readRestoreFile(file);
                  }}
                />
              </div>

              <div className="flex flex-wrap items-start justify-between gap-3 pt-3">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-medium text-[var(--color-danger)]">{t("settings.deleteAll")}</p>
                  <p className="mt-0.5 max-w-lg text-[11px] leading-relaxed text-[var(--color-muted)]">
                    {t("settings.deleteAllBody")}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  icon={<AlertTriangle size={13} />}
                  disabled={busy !== null}
                  onClick={() => {
                    setDeleteText("");
                    setDeleteOpen(true);
                  }}
                >
                  {t("common.delete")}
                </Button>
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-3">
          <section className="card p-4">
            <div className="flex items-center gap-2">
              <HardDrive size={15} className="text-[var(--color-accent)]" />
              <h3 className="text-[12.5px] font-semibold text-[var(--color-ink)]">{t("settings.storage")}</h3>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
              {loading || !counts
                ? t("common.loading")
                : t("settings.recordCounts", {
                    profiles: counts.profiles,
                    resumes: counts.resumes,
                    applications: counts.applications,
                  })}
            </p>
            {counts ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge tone="outline">{t("nav.resumes")}: {counts.resumes}</Badge>
                <Badge tone="outline">{t("nav.coverLetters")}: {counts.letters}</Badge>
                <Badge tone="outline">{t("nav.applications")}: {counts.applications}</Badge>
              </div>
            ) : null}
          </section>

          <section className="card p-4">
            <div className="flex items-center gap-2">
              <ShieldCheck size={15} className="text-[var(--color-accent)]" />
              <h3 className="text-[12.5px] font-semibold text-[var(--color-ink)]">{t("settings.privacy")}</h3>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">{t("settings.privacyBody")}</p>
          </section>

          <NavLink
            to="/settings/ai"
            className="card flex items-center justify-between gap-3 p-4 transition-colors hover:border-[var(--color-line-strong)]"
          >
            <div className="flex items-center gap-2">
              <KeyRound size={15} className="text-[var(--color-copper)]" />
              <div>
                <p className="text-[12.5px] font-semibold text-[var(--color-ink)]">{t("nav.aiSettings")}</p>
                <p className="text-[10.5px] text-[var(--color-muted)]">{t("ai.subtitle")}</p>
              </div>
            </div>
            <span className="text-[var(--color-muted)]">→</span>
          </NavLink>

          <section className="card p-4">
            <div className="flex items-center gap-2">
              <Info size={15} className="text-[var(--color-accent)]" />
              <h3 className="text-[12.5px] font-semibold text-[var(--color-ink)]">{t("settings.about")}</h3>
            </div>
            <dl className="mt-2 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--color-muted)]">{t("settings.version")}</dt>
                <dd className="font-medium text-[var(--color-ink-soft)]">{packageJson.version}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--color-muted)]">{t("settings.license")}</dt>
                <dd className="text-[var(--color-ink-soft)]">MIT</dd>
              </div>
            </dl>
            <p className="mt-2 border-t border-[var(--color-line)] pt-2 text-[10.5px] leading-relaxed text-[var(--color-muted)]">
              {t("settings.offline")}
            </p>
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title={t("settings.restore")}
        description={t("settings.restoreConfirm")}
        confirmLabel={t("settings.restore")}
        cancelLabel={t("common.cancel")}
        tone="primary"
        loading={busy === "restore"}
        onConfirm={() => void confirmRestore()}
        onClose={() => setPendingRestore(null)}
      />

      <Modal
        open={deleteOpen}
        onClose={() => {
          if (busy === "delete") return;
          setDeleteOpen(false);
          setDeleteText("");
        }}
        title={t("settings.deleteAll")}
        description={t("settings.deleteAllBody")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)} disabled={busy === "delete"}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={busy === "delete"}
              disabled={deleteText.trim() !== "DELETE"}
              onClick={() => void confirmDeleteAll()}
            >
              {t("settings.deleteAll")}
            </Button>
          </>
        }
      >
        <Field label={t("settings.deleteAllConfirm")}>
          <Input
            value={deleteText}
            autoFocus
            placeholder="DELETE"
            onChange={(event) => setDeleteText(event.target.value)}
          />
        </Field>
      </Modal>
    </div>
  );
}
