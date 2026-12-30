import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BriefcaseBusiness,
  CalendarClock,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
import type { ApplicationStatus, JobApplication } from "@/types/application";
import { APPLICATION_STATUSES, statusTone } from "@/types/application";
import type { ResumeSummary } from "@/lib/db/repositories/resumes";
import { useT, type TranslationKey } from "@/lib/i18n";
import { useUIStore } from "@/lib/store/ui";
import { useAsyncData } from "@/lib/hooks";
import { applicationRepository } from "@/lib/db/repositories/applications";
import { resumeRepository } from "@/lib/db/repositories/resumes";
import { toast } from "@/lib/store/toasts";
import { PageHeader, Badge, EmptyState, Segmented } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { formatDate, safeExternalUrl } from "@/lib/utils";

const statusKeys: Record<ApplicationStatus, TranslationKey> = {
  interested: "status.interested",
  preparing: "status.preparing",
  applied: "status.applied",
  interview: "status.interview",
  rejected: "status.rejected",
  accepted: "status.accepted",
};

type Draft = Partial<JobApplication>;

const emptyDraft = (): Draft => ({
  company: "",
  position: "",
  jobUrl: "",
  jobDescription: "",
  status: "interested",
  appliedAt: "",
  followUpAt: "",
  resumeId: null,
  notes: "",
});

export function ApplicationsPage() {
  const t = useT();
  const navigate = useNavigate();
  const language = useUIStore((state) => state.language);
  const { data, loading, reload } = useAsyncData(async () => {
    const [applications, stats, resumes] = await Promise.all([
      applicationRepository.list(),
      applicationRepository.stats(),
      resumeRepository.list(),
    ]);
    return { applications, stats, resumes };
  }, []);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | ApplicationStatus>("all");
  const [sort, setSort] = useState<"recent" | "applied" | "company">("recent");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<JobApplication | null>(null);
  const [busy, setBusy] = useState(false);

  const resumeTitle = (id: string | null): string => {
    if (!id) return t("applications.none");
    const resume = data?.resumes.find((item) => item.id === id);
    return resume?.title ?? t("applications.none");
  };

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = (data?.applications ?? []).filter((application) => {
      if (status !== "all" && application.status !== status) return false;
      if (!needle) return true;
      return [application.company, application.position, application.notes, application.jobUrl]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
    return [...list].sort((a, b) => {
      if (sort === "company") return a.company.localeCompare(b.company);
      if (sort === "applied") return (b.appliedAt || b.createdAt).localeCompare(a.appliedAt || a.createdAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [data, query, status, sort]);

  const openCreate = () => setDraft(emptyDraft());
  const openEdit = (application: JobApplication) => setDraft({ ...application });

  const save = async () => {
    if (!draft) return;
    if (!draft.company?.trim() || !draft.position?.trim()) {
      toast.error(t("applications.companyRequired"));
      return;
    }
    setSaving(true);
    try {
      if (draft.id) {
        await applicationRepository.save(draft as JobApplication);
        toast.success(t("applications.saved"));
      } else {
        await applicationRepository.create(draft);
        toast.success(t("applications.created"));
      }
      setDraft(null);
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
      await applicationRepository.remove(deleting.id);
      toast.success(t("applications.deleted"));
      setDeleting(null);
      reload();
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    } finally {
      setBusy(false);
    }
  };

  const overdue = (application: JobApplication) =>
    Boolean(application.followUpAt) &&
    new Date(application.followUpAt).getTime() < Date.now() &&
    !["rejected", "accepted"].includes(application.status);

  const stats = data?.stats;
  const resumeOptions: ResumeSummary[] = data?.resumes ?? [];

  return (
    <div className="page">
      <PageHeader
        eyebrow={t("nav.applications")}
        title={t("applications.title")}
        description={t("applications.subtitle")}
        actions={
          <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={openCreate}>
            {t("applications.add")}
          </Button>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: t("applications.statsTotal"), value: stats?.total ?? 0, icon: BriefcaseBusiness },
          { label: t("applications.statsActive"), value: stats?.active ?? 0, icon: CalendarClock },
          { label: t("applications.statsInterviews"), value: stats?.byStatus.interview ?? 0, icon: TrendingUp },
          { label: t("applications.statAccepted"), value: stats?.byStatus.accepted ?? 0, icon: Sparkles },
        ].map((stat) => (
          <div key={stat.label} className="stat-card">
            <div className="flex items-start justify-between">
              <p className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">{stat.label}</p>
              <stat.icon size={13} className="text-[var(--color-line-strong)]" />
            </div>
            <p className="mt-1.5 text-[26px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-[var(--color-ink)]">
              {loading ? "—" : stat.value}
            </p>
          </div>
        ))}
      </div>

      {(data?.applications.length ?? 0) > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] max-w-sm flex-1">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("applications.search")}
              className="ps-8"
            />
          </div>
          <Segmented
            value={status}
            onChange={setStatus}
            options={[{ value: "all", label: t("common.all") }, ...APPLICATION_STATUSES.map((value) => ({ value, label: t(statusKeys[value]) }))]}
          />
          <Select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} className="w-auto">
            <option value="recent">{t("applications.sortRecent")}</option>
            <option value="applied">{t("applications.sortApplied")}</option>
            <option value="company">{t("applications.sortCompany")}</option>
          </Select>
        </div>
      ) : null}

      {loading ? (
        <div className="card p-6 text-center text-[12px] text-[var(--color-muted)]">{t("common.loading")}</div>
      ) : !data?.applications.length ? (
        <EmptyState
          icon={<BriefcaseBusiness size={18} />}
          title={t("applications.empty")}
          description={t("applications.emptyBody")}
          action={
            <Button variant="primary" icon={<Plus size={14} />} onClick={openCreate}>
              {t("applications.add")}
            </Button>
          }
        />
      ) : !items.length ? (
        <EmptyState icon={<Search size={18} />} title={t("applications.emptyFiltered")} />
      ) : (
        <div className="space-y-2">
          {items.map((application) => (
            <article key={application.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-[13.5px] font-semibold text-[var(--color-ink)]">{application.position}</h2>
                    <span className={`badge ${statusTone[application.status]}`}>{t(statusKeys[application.status])}</span>
                    {overdue(application) ? <Badge tone="warning">{t("applications.overdueFollowUp")}</Badge> : null}
                  </div>
                  <p className="mt-0.5 truncate text-[12px] text-[var(--color-ink-soft)]">{application.company}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-[var(--color-muted)]">
                    {application.appliedAt ? (
                      <span>
                        {t("applications.date")}: {formatDate(application.appliedAt, language, "short")}
                      </span>
                    ) : null}
                    {application.followUpAt ? (
                      <span>
                        {t("applications.followUp")}: {formatDate(application.followUpAt, language, "short")}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1">
                      <BriefcaseBusiness size={11} /> {resumeTitle(application.resumeId)}
                    </span>
                    {safeExternalUrl(application.jobUrl) ? (
                      <a
                        href={safeExternalUrl(application.jobUrl) ?? undefined}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--color-accent)] hover:underline"
                      >
                        <ExternalLink size={11} /> {t("applications.jobUrl")}
                      </a>
                    ) : null}
                  </div>
                  {application.notes ? (
                    <p className="mt-2 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--color-muted)]">{application.notes}</p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {application.jobDescription ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Sparkles size={12} />}
                      onClick={() =>
                        navigate("/create", {
                          state: {
                            jobDescription: application.jobDescription,
                            targetRole: application.position,
                            company: application.company,
                          },
                        })
                      }
                    >
                      {t("dashboard.newResume")}
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" icon={<Pencil size={12} />} onClick={() => openEdit(application)}>
                    {t("common.edit")}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]"
                    aria-label={t("common.delete")}
                    onClick={() => setDeleting(application)}
                  >
                    <Trash2 size={13} />
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(draft)}
        onClose={() => setDraft(null)}
        title={draft?.id ? t("applications.editTitle") : t("applications.newTitle")}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDraft(null)} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void save()}>
              {t("common.save")}
            </Button>
          </>
        }
      >
        {draft ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("applications.company")} required>
              <Input value={draft.company ?? ""} onChange={(event) => setDraft({ ...draft, company: event.target.value })} />
            </Field>
            <Field label={t("applications.position")} required>
              <Input value={draft.position ?? ""} onChange={(event) => setDraft({ ...draft, position: event.target.value })} />
            </Field>
            <Field label={t("common.status")}>
              <Select
                value={draft.status ?? "interested"}
                onChange={(event) => setDraft({ ...draft, status: event.target.value as ApplicationStatus })}
              >
                {APPLICATION_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {t(statusKeys[value])}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("applications.jobUrl")}>
              <Input dir="ltr" value={draft.jobUrl ?? ""} onChange={(event) => setDraft({ ...draft, jobUrl: event.target.value })} />
            </Field>
            <Field label={t("applications.date")}>
              <Input
                type="date"
                value={draft.appliedAt ?? ""}
                onChange={(event) => setDraft({ ...draft, appliedAt: event.target.value })}
              />
            </Field>
            <Field label={t("applications.followUp")}>
              <Input
                type="date"
                value={draft.followUpAt ?? ""}
                onChange={(event) => setDraft({ ...draft, followUpAt: event.target.value })}
              />
            </Field>
            <Field label={t("applications.resume")} className="sm:col-span-2">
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
            <Field label={t("applications.notes")} className="sm:col-span-2">
              <Textarea
                value={draft.notes ?? ""}
                onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
              />
            </Field>
            <Field label={t("analyzer.jobDescription")} className="sm:col-span-2">
              <Textarea
                value={draft.jobDescription ?? ""}
                onChange={(event) => setDraft({ ...draft, jobDescription: event.target.value })}
                className="min-h-[120px]"
              />
            </Field>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("common.delete")}
        description={t("applications.deleteBody")}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        loading={busy}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
