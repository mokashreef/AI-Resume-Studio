import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Copy,
  Download,
  FileText,
  Files,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type { Resume, ResumeLanguage } from "@/types/resume";
import { useT } from "@/lib/i18n";
import { useUIStore } from "@/lib/store/ui";
import { useAsyncData } from "@/lib/hooks";
import { resumeRepository } from "@/lib/db/repositories/resumes";
import { toast } from "@/lib/store/toasts";
import { PageHeader, Badge, EmptyState, Segmented } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { ConfirmDialog } from "@/components/ui/Modal";
import { TemplatePreview } from "@/features/shared/TemplatePreview";
import { ExportDialog, defaultExportName } from "@/features/shared/ExportDialog";
import { formatDate } from "@/lib/utils";

export function ResumesPage() {
  const t = useT();
  const navigate = useNavigate();
  const language = useUIStore((state) => state.language);
  const { data, loading, reload } = useAsyncData(async () => {
    const summaries = await resumeRepository.list();
    const full = await Promise.all(summaries.map((item) => resumeRepository.get(item.id)));
    return full.filter((item): item is Resume => Boolean(item));
  }, []);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | ResumeLanguage>("all");
  const [deleting, setDeleting] = useState<Resume | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<Resume | null>(null);

  const resumes = useMemo(() => {
    const list = data ?? [];
    const needle = query.trim().toLowerCase();
    return list.filter((resume) => {
      if (filter !== "all" && resume.language !== filter) return false;
      if (!needle) return true;
      return [resume.title, resume.company, resume.targetRole].join(" ").toLowerCase().includes(needle);
    });
  }, [data, query, filter]);

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await resumeRepository.remove(deleting.id);
      toast.success(t("resumes.deleted"));
      setDeleting(null);
      reload();
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    } finally {
      setBusy(false);
    }
  };

  const duplicate = async (resume: Resume) => {
    try {
      const copy = await resumeRepository.create({
        profileId: resume.profileId,
        title: `${resume.title} · ${t("resumes.duplicate")}`,
        targetRole: resume.targetRole,
        company: resume.company,
        language: resume.language,
        document: resume.document,
        style: resume.style,
        applicationId: resume.applicationId,
      });
      toast.success(t("resumes.duplicated"));
      navigate(`/resumes/${copy.id}`);
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow={t("nav.resumes")}
        title={t("resumes.title")}
        description={t("resumes.subtitle")}
        actions={
          <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={() => navigate("/create")}>
            {t("resumes.new")}
          </Button>
        }
      />

      {!loading && (data?.length ?? 0) > 0 ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[220px] max-w-sm flex-1">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("resumes.search")}
              className="ps-8"
            />
          </div>
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: t("common.all") },
              { value: "en", label: t("common.english") },
              { value: "ar", label: t("common.arabic") },
            ]}
          />
        </div>
      ) : null}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <div key={index} className="card animate-pulse p-4">
              <div className="skeleton mb-3 aspect-[210/297] w-full rounded-lg" />
              <div className="skeleton mb-2 h-3 w-2/3 rounded" />
              <div className="skeleton h-2.5 w-1/2 rounded" />
            </div>
          ))}
        </div>
      ) : !data?.length ? (
        <EmptyState
          icon={<Files size={18} />}
          title={t("resumes.empty")}
          description={t("resumes.emptyBody")}
          action={
            <Button variant="primary" icon={<Plus size={14} />} onClick={() => navigate("/create")}>
              {t("resumes.new")}
            </Button>
          }
        />
      ) : !resumes.length ? (
        <EmptyState icon={<Search size={18} />} title={t("common.noResults")} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {resumes.map((resume) => (
            <article key={resume.id} className="card group flex flex-col overflow-hidden">
              <button
                type="button"
                onClick={() => navigate(`/resumes/${resume.id}`)}
                className="block border-b border-[var(--color-line)] bg-[var(--color-canvas)] p-4 text-start"
              >
                <TemplatePreview document={resume.document} style={resume.style} compact />
              </button>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-[13px] font-semibold text-[var(--color-ink)]">{resume.title}</h2>
                    <p className="truncate text-[11px] text-[var(--color-muted)]">
                      {[resume.company, resume.targetRole].filter(Boolean).join(" · ") || t("common.untitled")}
                    </p>
                  </div>
                  <Badge tone="outline">{resume.language === "ar" ? "AR" : "EN"}</Badge>
                </div>
                <p className="mt-0.5 text-[10.5px] text-[var(--color-muted)]">
                  {t("resumes.updated", { date: formatDate(resume.updatedAt, language, "short") })}
                </p>
                <div className="mt-3 flex items-center gap-1.5 border-t border-[var(--color-line)] pt-3">
                  <Button size="sm" variant="secondary" icon={<FileText size={12} />} onClick={() => navigate(`/resumes/${resume.id}`)}>
                    {t("resumes.open")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Download size={12} />}
                    onClick={() => setExporting(resume)}
                    aria-label={t("common.export")}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Copy size={12} />}
                    onClick={() => void duplicate(resume)}
                    aria-label={t("common.duplicate")}
                  />
                  <span className="flex-1" />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={12} />}
                    className="text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]"
                    onClick={() => setDeleting(resume)}
                    aria-label={t("resumes.delete")}
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("resumes.delete")}
        description={t("resumes.deleteBody")}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        loading={busy}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />

      {exporting ? (
        <ExportDialog
          open
          onClose={() => setExporting(null)}
          kind="resume"
          document={exporting.document}
          style={exporting.style}
          defaultName={defaultExportName({
            kind: "resume",
            fullName: exporting.document.basics.fullName,
            targetRole: exporting.targetRole,
            company: exporting.company,
          })}
        />
      ) : null}
    </div>
  );
}
