import { useMemo, useState } from "react";
import {
  Copy,
  Download,
  FileText,
  Loader2,
  Pencil,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { CoverLetter } from "@/types/application";
import type { JobApplication } from "@/types/application";
import type { ResumeLanguage } from "@/types/resume";
import { defaultResumeStyle } from "@/types/resume";
import { useT } from "@/lib/i18n";
import { useUIStore } from "@/lib/store/ui";
import { useProfileStore } from "@/lib/store/profile";
import { useAsyncData } from "@/lib/hooks";
import {
  applicationRepository,
  activityRepository,
  coverLetterRepository,
} from "@/lib/db/repositories/applications";
import { resumeRepository } from "@/lib/db/repositories/resumes";
import { generateCoverLetter } from "@/lib/ai/tasks/coverLetter";
import { describeAIError } from "@/lib/ai/client";
import { buildBasics } from "@/lib/resume/build";
import { validateText, type ValidationReport } from "@/lib/resume/validate";
import { toast } from "@/lib/store/toasts";
import { copyText, formatDate, wordCount } from "@/lib/utils";
import { PageHeader, Badge, EmptyState } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { ValidationPanel } from "@/features/shared/ValidationPanel";
import { ExportDialog, defaultExportName } from "@/features/shared/ExportDialog";

type Draft = Partial<CoverLetter>;

export function CoverLettersPage() {
  const t = useT();
  const language = useUIStore((state) => state.language);
  const profile = useProfileStore((state) => state.profile);
  const { data, loading, reload } = useAsyncData(async () => {
    const [letters, applications, resumes] = await Promise.all([
      coverLetterRepository.list(),
      applicationRepository.list(),
      resumeRepository.list(),
    ]);
    return { letters, applications, resumes };
  }, []);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validation, setValidation] = useState<ValidationReport | null>(null);
  const [deleting, setDeleting] = useState<CoverLetter | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<CoverLetter | null>(null);

  const openNew = () => {
    setValidation(null);
    setDraft({
      title: t("cover.new"),
      company: "",
      targetRole: profile?.personal.professionalTitle ?? "",
      language,
      jobDescription: "",
      content: "",
      applicationId: null,
      resumeId: null,
      style: defaultResumeStyle,
    });
  };

  const openEdit = (letter: CoverLetter) => {
    setValidation(
      profile ? validateText(letter.content, profile, { allowTerms: [letter.targetRole, letter.company] }) : null,
    );
    setDraft({ ...letter });
  };

  const applyApplication = (applicationId: string) => {
    if (!draft) return;
    const application = data?.applications.find((item) => item.id === applicationId);
    if (!application) {
      setDraft({ ...draft, applicationId: null });
      return;
    }
    setDraft({
      ...draft,
      applicationId: application.id,
      company: application.company,
      targetRole: application.position,
      jobDescription: application.jobDescription || draft.jobDescription,
    });
  };

  const generate = async (forceLocal: boolean) => {
    if (!draft || !profile) return;
    if (!draft.jobDescription?.trim()) {
      toast.error(t("analyzer.emptyDescription"));
      return;
    }
    setGenerating(true);
    try {
      const generated = await generateCoverLetter({
        profile,
        jobDescription: draft.jobDescription,
        targetRole: draft.targetRole ?? "",
        company: draft.company ?? "",
        language: (draft.language ?? language) as ResumeLanguage,
        forceLocal,
        applicationId: draft.applicationId ?? null,
        resumeId: draft.resumeId ?? null,
      });
      setDraft({
        ...draft,
        content: generated.content,
        title: draft.title?.trim() && draft.title !== t("cover.new")
          ? draft.title
          : [draft.targetRole, draft.company].filter(Boolean).join(" — ") || t("cover.title"),
      });
      setValidation(generated.validation);
      toast.success(t("cover.saved"), generated.engine === "ai" ? t("import.aiEngine") : t("cover.localHint"));
    } catch (reason) {
      toast.error(t("common.error"), describeAIError(reason, t));
    } finally {
      setGenerating(false);
    }
  };

  const save = async () => {
    if (!draft || !profile) return;
    if (!draft.content?.trim()) {
      toast.error(t("cover.content"));
      return;
    }
    setSaving(true);
    try {
      if (draft.id) {
        await coverLetterRepository.save(draft as CoverLetter);
      } else {
        await coverLetterRepository.create(draft);
      }
      await activityRepository
        .log({
          type: "cover-letter",
          title: draft.title || t("cover.title"),
          detail: draft.company ?? "",
          entityId: draft.id ?? null,
        })
        .catch(() => undefined);
      toast.success(t("cover.saved"));
      setDraft(null);
      setValidation(null);
      reload();
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await coverLetterRepository.remove(deleting.id);
      toast.success(t("cover.deleted"));
      setDeleting(null);
      reload();
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    } finally {
      setBusy(false);
    }
  };

  const copy = async (letter: CoverLetter) => {
    const ok = await copyText(letter.content);
    if (ok) toast.success(t("common.copied"));
    else toast.error(t("common.error"));
  };

  const applications = data?.applications ?? [];
  const resumeOptions = data?.resumes ?? [];

  const counts = useMemo(
    () => ({
      total: data?.letters.length ?? 0,
      words: data?.letters.reduce((sum, letter) => sum + wordCount(letter.content), 0) ?? 0,
    }),
    [data],
  );

  return (
    <div className="page">
      <PageHeader
        eyebrow={t("nav.coverLetters")}
        title={t("cover.title")}
        description={t("cover.subtitle")}
        actions={
          <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={openNew} disabled={!profile}>
            {t("cover.new")}
          </Button>
        }
      />

      {!profile ? (
        <EmptyState title={t("analyzer.noProfile")} />
      ) : loading ? (
        <div className="card p-6 text-center text-[12px] text-[var(--color-muted)]">{t("common.loading")}</div>
      ) : !data?.letters.length ? (
        <EmptyState
          icon={<PenLine size={18} />}
          title={t("cover.empty")}
          description={t("cover.emptyBody")}
          action={
            <Button variant="primary" icon={<Plus size={14} />} onClick={openNew}>
              {t("cover.new")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-muted)]">
            <Badge tone="outline">{counts.total}</Badge>
            <span>{t("cover.title")}</span>
            <span>·</span>
            <span>{t("cover.wordCount", { count: counts.words })}</span>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {data.letters.map((letter) => (
              <article key={letter.id} className="card flex flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-[13px] font-semibold text-[var(--color-ink)]">{letter.title}</h2>
                    <p className="truncate text-[11px] text-[var(--color-muted)]">
                      {[letter.company, letter.targetRole].filter(Boolean).join(" · ") || t("common.untitled")}
                    </p>
                  </div>
                  <Badge tone="outline">{letter.language === "ar" ? "AR" : "EN"}</Badge>
                </div>
                <p className="mt-2 line-clamp-3 flex-1 text-[11.5px] leading-relaxed text-[var(--color-ink-soft)]">
                  {letter.content}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--color-line)] pt-3">
                  <span className="me-auto text-[10px] text-[var(--color-muted)]">
                    {formatDate(letter.updatedAt, language, "short")} · {t("cover.wordCount", { count: wordCount(letter.content) })}
                  </span>
                  <Button size="sm" variant="secondary" icon={<Pencil size={12} />} onClick={() => openEdit(letter)}>
                    {t("common.edit")}
                  </Button>
                  <Button size="sm" variant="ghost" icon={<Copy size={12} />} onClick={() => void copy(letter)} aria-label={t("cover.copy")} />
                  <Button size="sm" variant="ghost" icon={<Download size={12} />} onClick={() => setExporting(letter)} aria-label={t("common.export")} />
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-[var(--color-danger)]"
                    icon={<Trash2 size={12} />}
                    onClick={() => setDeleting(letter)}
                    aria-label={t("common.delete")}
                  />
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <Modal
        open={Boolean(draft)}
        onClose={() => setDraft(null)}
        title={draft?.id ? t("cover.edit") : t("cover.new")}
        size="xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDraft(null)} disabled={saving || generating}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="secondary"
              icon={generating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              loading={generating}
              disabled={saving}
              onClick={() => void generate(false)}
            >
              {draft?.content?.trim() ? t("cover.regenerate") : t("cover.generate")}
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void save()} disabled={generating}>
              {t("common.save")}
            </Button>
          </>
        }
      >
        {draft ? (
          <div className="grid gap-3 lg:grid-cols-[1fr_1fr]">
            <div className="space-y-3">
              <Field label={t("cover.name")}>
                <Input value={draft.title ?? ""} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("cover.role")}>
                  <Input value={draft.targetRole ?? ""} onChange={(event) => setDraft({ ...draft, targetRole: event.target.value })} />
                </Field>
                <Field label={t("cover.company")}>
                  <Input value={draft.company ?? ""} onChange={(event) => setDraft({ ...draft, company: event.target.value })} />
                </Field>
                <Field label={t("common.language")}>
                  <Select
                    value={draft.language ?? "en"}
                    onChange={(event) => setDraft({ ...draft, language: event.target.value as ResumeLanguage })}
                  >
                    <option value="en">{t("common.english")}</option>
                    <option value="ar">{t("common.arabic")}</option>
                  </Select>
                </Field>
                <Field label={t("common.resume")}>
                  <Select
                    value={draft.resumeId ?? ""}
                    onChange={(event) => setDraft({ ...draft, resumeId: event.target.value || null })}
                  >
                    <option value="">{t("applications.none")}</option>
                    {resumeOptions.map((resume) => (
                      <option key={resume.id} value={resume.id}>
                        {resume.title}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field label={t("applications.application")}>
                <Select value={draft.applicationId ?? ""} onChange={(event) => applyApplication(event.target.value)}>
                  <option value="">{t("analyzer.addApplication")}</option>
                  {applications.map((application: JobApplication) => (
                    <option key={application.id} value={application.id}>
                      {application.position} — {application.company}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("cover.jobDescription")} hint={t("cover.generateHint")}>
                <Textarea
                  value={draft.jobDescription ?? ""}
                  onChange={(event) => setDraft({ ...draft, jobDescription: event.target.value })}
                  placeholder={t("cover.jobPlaceholder")}
                  className="min-h-[150px]"
                />
              </Field>
              <p className="rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] px-3 py-2 text-[10.5px] leading-relaxed text-[var(--color-muted)]">
                {t("cover.localHint")}
              </p>
            </div>

            <div className="flex min-h-[360px] flex-col">
              <div className="mb-1 flex items-center justify-between">
                <span className="label mb-0">{t("cover.content")}</span>
                <span className="text-[10px] text-[var(--color-muted)]">
                  {t("cover.wordCount", { count: wordCount(draft.content ?? "") })}
                </span>
              </div>
              <Textarea
                value={draft.content ?? ""}
                onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                className="min-h-[300px] flex-1 font-[var(--font-serif)] text-[13px] leading-relaxed"
                dir={draft.language === "ar" ? "rtl" : "ltr"}
              />
              {validation ? <ValidationPanel report={validation} className="mt-2" compact /> : null}
              <div className="mt-2 flex items-center justify-between text-[10px] text-[var(--color-muted)]">
                <span>{t("cover.generateHint")}</span>
                <span className="inline-flex items-center gap-1">
                  <FileText size={11} /> {draft.content?.split(/\n\s*\n/).filter(Boolean).length ?? 0}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("cover.deleted")}
        description={t("cover.deleteBody")}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        loading={busy}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />

      {exporting && profile ? (
        <ExportDialog
          open
          onClose={() => setExporting(null)}
          kind="cover-letter"
          letter={exporting}
          basics={buildBasics(profile)}
          defaultName={defaultExportName({
            kind: "cover-letter",
            fullName: profile.personal.fullName,
            targetRole: exporting.targetRole,
            company: exporting.company,
          })}
        />
      ) : null}
    </div>
  );
}
