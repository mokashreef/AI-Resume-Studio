import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  ChevronDown,
  FileInput,
  FolderKanban,
  GraduationCap,
  Inbox,
  Languages as LanguagesIcon,
  Loader2,
  Sparkles,
  Trash2,
  UploadCloud,
  UserRound,
  Wrench,
} from "lucide-react";
import type { ImportedCvDraft } from "@/types/analysis";
import type { Profile } from "@/types/profile";
import { useT, type TranslationKey } from "@/lib/i18n";
import { useProfileStore } from "@/lib/store/profile";
import { useUIStore } from "@/lib/store/ui";
import { toast } from "@/lib/store/toasts";
import { activityRepository } from "@/lib/db/repositories/applications";
import { extractFileText, MAX_IMPORT_BYTES } from "@/lib/import/extract";
import { parseCvLocally, draftToEntities, mergeEntities, mergePersonal } from "@/lib/import/parseText";
import { structureCv } from "@/lib/ai/tasks/importCv";
import { describeAIError } from "@/lib/ai/client";
import { PageHeader, Badge, EmptyState } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { importError } from "@/features/shared/errors";

type Step = "upload" | "review" | "done";
type MergeStrategy = "merge" | "replace";
type ProposalSection = "experiences" | "education" | "skills" | "projects" | "certifications" | "languages";

const SECTION_PREFIX: Record<ProposalSection, string> = {
  experiences: "exp",
  education: "edu",
  skills: "skill",
  projects: "proj",
  certifications: "cert",
  languages: "lang",
};

const MOVE_TARGETS: Array<{ key: ProposalSection; labelKey: TranslationKey }> = [
  { key: "experiences", labelKey: "import.detectedExperience" },
  { key: "education", labelKey: "import.detectedEducation" },
  { key: "skills", labelKey: "import.detectedSkills" },
  { key: "projects", labelKey: "import.detectedProjects" },
  { key: "certifications", labelKey: "import.detectedCertifications" },
  { key: "languages", labelKey: "import.detectedLanguages" },
];

function makeEntry(target: ProposalSection, text: string) {
  switch (target) {
    case "skills":
      return { name: text, category: "technical" as const, proficiency: "intermediate" as const, years: null };
    case "certifications":
      return { name: text, issuer: "", issueDate: "", credentialUrl: "", description: "" };
    case "experiences":
      return { company: "", jobTitle: text, employmentType: "", location: "", startDate: "", endDate: "", isCurrent: false, responsibilities: [], achievements: [], technologies: [] };
    case "education":
      return { institution: "", qualification: text, fieldOfStudy: "", kind: "other" as const, location: "", startDate: "", endDate: "", description: "" };
    case "projects":
      return { name: text, description: "", role: "", technologies: [], achievements: [], projectUrl: "", repoUrl: "" };
    case "languages":
      return { name: text, proficiency: "intermediate" as const };
  }
}

const personalFields: Array<{ key: keyof Profile["personal"]; labelKey: TranslationKey }> = [
  { key: "fullName", labelKey: "profile.fullName" },
  { key: "professionalTitle", labelKey: "profile.professionalTitle" },
  { key: "email", labelKey: "profile.email" },
  { key: "phone", labelKey: "profile.phone" },
  { key: "location", labelKey: "profile.location" },
  { key: "linkedin", labelKey: "profile.linkedin" },
  { key: "github", labelKey: "profile.github" },
  { key: "portfolio", labelKey: "profile.portfolio" },
  { key: "website", labelKey: "profile.website" },
  { key: "summary", labelKey: "profile.summary" },
];

export function ImportPage() {
  const t = useT();
  const navigate = useNavigate();
  const profile = useProfileStore((state) => state.profile);
  const saveProfile = useProfileStore((state) => state.save);
  const language = useUIStore((state) => state.language);

  const [step, setStep] = useState<Step>("upload");
  const [busy, setBusy] = useState<"reading" | "parsing" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ImportedCvDraft | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [strategy, setStrategy] = useState<MergeStrategy>("merge");
  const [dragging, setDragging] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const toggle = (key: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const acceptAll = (checked: boolean) => {
    if (!draft) return;
    if (!checked) {
      setSelected(new Set());
      return;
    }
    const keys = new Set<string>();
    for (const field of personalFields) {
      if (draft.proposal.personal[field.key]) keys.add(`personal:${field.key}`);
    }
    draft.proposal.experiences.forEach((_, index) => keys.add(`exp:${index}`));
    draft.proposal.education.forEach((_, index) => keys.add(`edu:${index}`));
    draft.proposal.certifications.forEach((_, index) => keys.add(`cert:${index}`));
    draft.proposal.skills.forEach((_, index) => keys.add(`skill:${index}`));
    draft.proposal.projects.forEach((_, index) => keys.add(`proj:${index}`));
    draft.proposal.languages.forEach((_, index) => keys.add(`lang:${index}`));
    setSelected(keys);
  };

  /** Re-select every item in a section after its list changes. */
  const selectAllIn = (section: ProposalSection, length: number) => {
    const prefix = SECTION_PREFIX[section];
    setSelected((current) => {
      const next = new Set(current);
      for (const key of current) if (key.startsWith(`${prefix}:`)) next.delete(key);
      for (let index = 0; index < length; index += 1) next.add(`${prefix}:${index}`);
      return next;
    });
  };

  const removeFrom = (section: ProposalSection, index: number) => {
    if (!draft) return;
    const list = draft.proposal[section].filter((_, itemIndex) => itemIndex !== index);
    setDraft({ ...draft, proposal: { ...draft.proposal, [section]: list } });
    selectAllIn(section, list.length);
  };

  const moveUnclassified = (index: number, target: ProposalSection) => {
    if (!draft) return;
    const text = draft.proposal.unclassified[index];
    if (!text) return;
    const unclassified = draft.proposal.unclassified.filter((_, itemIndex) => itemIndex !== index);
    const list = [...draft.proposal[target], makeEntry(target, text)];
    setDraft({ ...draft, proposal: { ...draft.proposal, unclassified, [target]: list } });
    selectAllIn(target, list.length);
  };

  const removeUnclassified = (index: number) => {
    if (!draft) return;
    const unclassified = draft.proposal.unclassified.filter((_, itemIndex) => itemIndex !== index);
    setDraft({ ...draft, proposal: { ...draft.proposal, unclassified } });
  };

  const processFile = async (file: File) => {
    setError(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setError(t("import.fileTooLarge"));
      return;
    }
    setBusy("reading");
    try {
      const extracted = await extractFileText(file);
      setBusy("parsing");
      let result: ImportedCvDraft;
      try {
        result = await structureCv(extracted);
      } catch (reason) {
        console.error("AI import failed, falling back to the local parser", reason);
        result = parseCvLocally(extracted.text, extracted.fileName, extracted.fileType);
        result.notes.push(`${t("import.aiFailed")} ${describeAIError(reason, t)}`);
      }
      setDraft(result);
      const keys = new Set<string>();
      for (const field of personalFields) {
        if (result.proposal.personal[field.key]) keys.add(`personal:${field.key}`);
      }
      result.proposal.experiences.forEach((_, index) => keys.add(`exp:${index}`));
      result.proposal.education.forEach((_, index) => keys.add(`edu:${index}`));
      result.proposal.certifications.forEach((_, index) => keys.add(`cert:${index}`));
      result.proposal.skills.forEach((_, index) => keys.add(`skill:${index}`));
      result.proposal.projects.forEach((_, index) => keys.add(`proj:${index}`));
      result.proposal.languages.forEach((_, index) => keys.add(`lang:${index}`));
      setSelected(keys);
      setStep("review");
    } catch (reason) {
      setError(importError(reason, t));
    } finally {
      setBusy(null);
    }
  };

  const approve = async () => {
    if (!draft || !profile) return;
    const filtered: ImportedCvDraft = {
      ...draft,
      proposal: {
        personal: Object.fromEntries(
          personalFields
            .filter((field) => selected.has(`personal:${field.key}`))
            .map((field) => [field.key, draft.proposal.personal[field.key]])
            .filter(([, value]) => Boolean(value)),
        ),
        experiences: draft.proposal.experiences.filter((_, index) => selected.has(`exp:${index}`)),
        education: draft.proposal.education.filter((_, index) => selected.has(`edu:${index}`)),
        certifications: draft.proposal.certifications.filter((_, index) => selected.has(`cert:${index}`)),
        skills: draft.proposal.skills.filter((_, index) => selected.has(`skill:${index}`)),
        projects: draft.proposal.projects.filter((_, index) => selected.has(`proj:${index}`)),
        languages: draft.proposal.languages.filter((_, index) => selected.has(`lang:${index}`)),
        unclassified: [],
      },
    };
    const entities = draftToEntities(filtered);
    const merged = mergeEntities(profile, entities, strategy);
    const personalKeys = personalFields
      .map((field) => field.key)
      .filter((key) => selected.has(`personal:${key}`));
    const next: Profile = {
      ...merged,
      personal: mergePersonal(profile, filtered.proposal.personal, personalKeys),
    };
    setBusy("saving");
    try {
      await saveProfile(next);
      await activityRepository
        .log({
          type: "import",
          title: draft.fileName,
          detail: t("import.saved"),
          entityId: profile.id,
        })
        .catch(() => undefined);
      toast.success(t("import.saved"));
      setStep("done");
    } catch (reason) {
      toast.error(t("import.failed"), importError(reason, t));
    } finally {
      setBusy(null);
    }
  };

  const reset = () => {
    setDraft(null);
    setSelected(new Set());
    setStep("upload");
    setError(null);
    setShowRaw(false);
  };

  const counts = draft
    ? {
        personal: personalFields.filter((field) => draft.proposal.personal[field.key]).length,
        experiences: draft.proposal.experiences.length,
        education: draft.proposal.education.length,
        certifications: draft.proposal.certifications.length,
        skills: draft.proposal.skills.length,
        projects: draft.proposal.projects.length,
        languages: draft.proposal.languages.length,
        unclassified: draft.proposal.unclassified.length,
      }
    : null;

  return (
    <div className="page">
      <PageHeader
        eyebrow={t("nav.import")}
        title={t("import.title")}
        description={t("import.subtitle")}
        actions={
          step === "review" ? (
            <Button variant="ghost" size="sm" onClick={reset}>
              {t("common.back")}
            </Button>
          ) : null
        }
      />

      <ol className="mb-5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-muted)]">
        {(["upload", "review", "done"] as Step[]).map((item, index) => (
          <li key={item} className="flex items-center gap-2">
            <span
              className={cn(
                "flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-semibold",
                step === item
                  ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                  : index < (["upload", "review", "done"] as Step[]).indexOf(step)
                    ? "border-[var(--color-success)]/40 bg-[var(--color-success-soft)] text-[var(--color-success)]"
                    : "border-[var(--color-line-strong)] text-[var(--color-muted)]",
              )}
            >
              {index + 1}
            </span>
            <span className={step === item ? "font-medium text-[var(--color-ink)]" : ""}>
              {t(item === "upload" ? "import.stepUpload" : item === "review" ? "import.stepReview" : "import.stepDone")}
            </span>
            {index < 2 ? <ArrowRight size={11} className="text-[var(--color-line-strong)] rtl:rotate-180" /> : null}
          </li>
        ))}
      </ol>

      {step === "upload" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files[0];
              if (file) void processFile(file);
            }}
            className={cn(
              "card flex min-h-[360px] flex-col items-center justify-center px-6 py-14 text-center transition-colors",
              dragging && "border-[var(--color-accent)] bg-[var(--color-accent-soft)]",
            )}
          >
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--color-line)] bg-[var(--color-raised)] text-[var(--color-accent)]">
              {busy ? <Loader2 size={24} className="animate-spin" /> : <UploadCloud size={24} />}
            </div>
            <p className="serif-display text-[24px] text-[var(--color-ink)]">
              {busy === "reading"
                ? t("import.extracting")
                : busy === "parsing"
                  ? t("import.parsing")
                  : t("import.dropTitle")}
            </p>
            <p className="mt-1.5 max-w-sm text-[12px] leading-relaxed text-[var(--color-muted)]">
              {busy === "parsing" ? t("import.analyzingWithAI") : t("import.dropHint")}
            </p>
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void processFile(file);
                event.target.value = "";
              }}
            />
            <Button
              className="mt-5"
              variant="primary"
              icon={<FileInput size={14} />}
              disabled={Boolean(busy)}
              onClick={() => inputRef.current?.click()}
            >
              {t("import.choose")}
            </Button>
            {error ? (
              <p className="mt-4 max-w-sm rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-3 py-2 text-[11.5px] text-[var(--color-danger)]">
                {error}
              </p>
            ) : null}
            {!profile ? <p className="mt-4 text-[11px] text-[var(--color-muted)]">{t("common.loading")}</p> : null}
          </div>

          <aside className="space-y-4">
            <section className="card p-5">
              <p className="eyebrow mb-2">{t("import.review")}</p>
              <p className="text-[12px] leading-relaxed text-[var(--color-muted)]">{t("import.reviewHint")}</p>
            </section>
            <section className="card p-5">
              <p className="eyebrow mb-2">{t("settings.privacy")}</p>
              <p className="text-[12px] leading-relaxed text-[var(--color-muted)]">{t("settings.privacyBody")}</p>
            </section>
          </aside>
        </div>
      ) : null}

      {step === "review" && draft && counts ? (
        <div className="space-y-4">
          <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
                <FileInput size={16} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium text-[var(--color-ink)]">{draft.fileName}</p>
                <p className="text-[11px] text-[var(--color-muted)]">
                  {t("import.foundItems", { count: counts.experiences + counts.education + counts.skills + counts.projects })}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={draft.engine === "ai" ? "accent" : "neutral"}>
                {draft.engine === "ai" ? t("import.aiEngine") : t("import.localEngine")}
              </Badge>
              <Button size="sm" variant="ghost" onClick={() => acceptAll(selected.size === 0)}>
                {selected.size === 0 ? t("import.acceptAll") : t("common.clear")}
              </Button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <ReviewCard
              icon={<UserRound size={14} />}
              title={t("import.detectedPersonal")}
              count={counts.personal}
            >
              <div className="space-y-2">
                {personalFields.map((field) => {
                  const value = draft.proposal.personal[field.key];
                  if (!value) return null;
                  const key = `personal:${field.key}`;
                  return (
                    <label
                      key={field.key}
                      className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-0.5 hover:bg-[var(--color-raised)]"
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={(event) => toggle(key, event.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-accent)]"
                      />
                      <span className="min-w-0">
                        <span className="block text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
                          {t(field.labelKey)}
                        </span>
                        <span className="block break-words text-[11.5px] text-[var(--color-ink)]">{value}</span>
                      </span>
                    </label>
                  );
                })}
                {counts.personal === 0 ? <p className="text-[11px] text-[var(--color-muted)]">{t("common.noResults")}</p> : null}
              </div>
            </ReviewCard>

            <ReviewCard icon={<BriefcaseBusiness size={14} />} title={t("import.detectedExperience")} count={counts.experiences}>
              <div className="space-y-2">
                {draft.proposal.experiences.map((item, index) => {
                  const key = `exp:${index}`;
                  return (
                    <label key={key} className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-0.5 hover:bg-[var(--color-raised)]">
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={(event) => toggle(key, event.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-accent)]"
                      />
                      <span className="min-w-0">
                        <span className="block text-[12px] font-medium text-[var(--color-ink)]">
                          {[item.jobTitle, item.company].filter(Boolean).join(" — ") || t("common.untitled")}
                        </span>
                        <span className="block text-[10.5px] text-[var(--color-muted)]">
                          {[item.startDate, item.isCurrent ? t("common.present") : item.endDate].filter(Boolean).join(" – ")}
                          {item.responsibilities?.length ? ` · ${item.responsibilities.length}` : ""}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="ms-auto shrink-0 rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-raised)] hover:text-[var(--color-danger)]"
                        aria-label={t("import.remove")}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          removeFrom("experiences", index);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </label>
                  );
                })}
                {counts.experiences === 0 ? <p className="text-[11px] text-[var(--color-muted)]">{t("common.noResults")}</p> : null}
              </div>
            </ReviewCard>

            <ReviewCard icon={<GraduationCap size={14} />} title={t("import.detectedEducation")} count={counts.education}>
              <div className="space-y-2">
                {draft.proposal.education.map((item, index) => {
                  const key = `edu:${index}`;
                  return (
                    <label key={key} className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-0.5 hover:bg-[var(--color-raised)]">
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={(event) => toggle(key, event.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-accent)]"
                      />
                      <span className="min-w-0">
                        <span className="block text-[12px] font-medium text-[var(--color-ink)]">
                          {[item.qualification, item.fieldOfStudy].filter(Boolean).join(", ") || item.institution || t("common.untitled")}
                        </span>
                        <span className="block text-[10.5px] text-[var(--color-muted)]">
                          {[item.institution, item.endDate].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="ms-auto shrink-0 rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-raised)] hover:text-[var(--color-danger)]"
                        aria-label={t("import.remove")}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          removeFrom("education", index);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </label>
                  );
                })}
                {counts.education === 0 ? <p className="text-[11px] text-[var(--color-muted)]">{t("common.noResults")}</p> : null}
              </div>
            </ReviewCard>

            <ReviewCard icon={<Wrench size={14} />} title={t("import.detectedSkills")} count={counts.skills}>
              <div className="flex flex-wrap gap-1.5">
                {draft.proposal.skills.map((item, index) => {
                  const key = `skill:${index}`;
                  const active = selected.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggle(key, !active)}
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px] transition-colors",
                        active
                          ? "border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                          : "border-[var(--color-line)] text-[var(--color-muted)] line-through",
                      )}
                    >
                      {item.name}
                    </button>
                  );
                })}
                {counts.skills === 0 ? <p className="text-[11px] text-[var(--color-muted)]">{t("common.noResults")}</p> : null}
              </div>
            </ReviewCard>

            <ReviewCard icon={<FolderKanban size={14} />} title={t("import.detectedProjects")} count={counts.projects}>
              <div className="space-y-2">
                {draft.proposal.projects.map((item, index) => {
                  const key = `proj:${index}`;
                  return (
                    <label key={key} className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-0.5 hover:bg-[var(--color-raised)]">
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={(event) => toggle(key, event.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-accent)]"
                      />
                      <span className="min-w-0">
                        <span className="block text-[12px] font-medium text-[var(--color-ink)]">{item.name || t("common.untitled")}</span>
                        <span className="line-clamp-2 block text-[10.5px] text-[var(--color-muted)]">{item.description}</span>
                      </span>
                      <button
                        type="button"
                        className="ms-auto shrink-0 rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-raised)] hover:text-[var(--color-danger)]"
                        aria-label={t("import.remove")}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          removeFrom("projects", index);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </label>
                  );
                })}
                {counts.projects === 0 ? <p className="text-[11px] text-[var(--color-muted)]">{t("common.noResults")}</p> : null}
              </div>
            </ReviewCard>

            <ReviewCard icon={<LanguagesIcon size={14} />} title={t("import.detectedCertifications")} count={counts.certifications}>
              <div className="space-y-2">
                {draft.proposal.certifications.map((item, index) => {
                  const key = `cert:${index}`;
                  return (
                    <label key={key} className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-0.5 hover:bg-[var(--color-raised)]">
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={(event) => toggle(key, event.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-accent)]"
                      />
                      <span className="text-[11.5px] text-[var(--color-ink)]">{item.name}</span>
                      <button
                        type="button"
                        className="ms-auto shrink-0 rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-raised)] hover:text-[var(--color-danger)]"
                        aria-label={t("import.remove")}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          removeFrom("certifications", index);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </label>
                  );
                })}
                {counts.certifications === 0 ? <p className="text-[11px] text-[var(--color-muted)]">{t("common.noResults")}</p> : null}
                <p className="pt-1 text-[10px] uppercase tracking-wide text-[var(--color-muted)]">{t("import.detectedLanguages")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {draft.proposal.languages.map((item, index) => {
                    const key = `lang:${index}`;
                    const active = selected.has(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggle(key, !active)}
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11px]",
                          active
                            ? "border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                            : "border-[var(--color-line)] text-[var(--color-muted)] line-through",
                        )}
                      >
                        {item.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </ReviewCard>

            <ReviewCard icon={<Inbox size={14} />} title={t("import.unclassified")} count={counts.unclassified}>
              <div className="space-y-2">
                {draft.proposal.unclassified.map((line, index) => (
                  <div
                    key={`un:${index}`}
                    className="flex items-start gap-2 rounded-md border border-dashed border-[var(--color-line)] px-2 py-1.5"
                  >
                    <span className="min-w-0 flex-1 break-words text-[11.5px] text-[var(--color-ink-soft)]">{line}</span>
                    <select
                      defaultValue=""
                      onChange={(event) => {
                        const value = event.target.value;
                        if (!value) return;
                        moveUnclassified(index, value as ProposalSection);
                      }}
                      className="shrink-0 rounded border border-[var(--color-line)] bg-[var(--color-raised)] px-1 py-0.5 text-[10.5px] text-[var(--color-ink)]"
                      aria-label={t("import.moveTo")}
                    >
                      <option value="">{t("import.moveTo")}</option>
                      {MOVE_TARGETS.map((target) => (
                        <option key={target.key} value={target.key}>
                          {t(target.labelKey)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="shrink-0 rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-raised)] hover:text-[var(--color-danger)]"
                      aria-label={t("import.remove")}
                      onClick={() => removeUnclassified(index)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
                {counts.unclassified === 0 ? <p className="text-[11px] text-[var(--color-muted)]">{t("common.noResults")}</p> : null}
                <p className="pt-1 text-[10.5px] leading-snug text-[var(--color-muted)]">{t("import.unclassifiedHint")}</p>
              </div>
            </ReviewCard>
          </div>

          {draft.notes.length ? (
            <div className="card p-4">
              <p className="eyebrow mb-1.5">{t("import.notes")}</p>
              <ul className="list-inside list-disc space-y-1 text-[11.5px] text-[var(--color-muted)]">
                {draft.notes.map((note, index) => (
                  <li key={index}>{note}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="card overflow-hidden">
            <button
              type="button"
              onClick={() => setShowRaw((value) => !value)}
              className="flex w-full items-center justify-between px-4 py-3 text-[12px] font-medium text-[var(--color-ink)]"
              aria-expanded={showRaw}
            >
              {t("import.rawText")}
              <ChevronDown size={14} className={cn("transition-transform", showRaw && "rotate-180")} />
            </button>
            {showRaw ? (
              <pre className="max-h-64 overflow-auto scroll-thin whitespace-pre-wrap border-t border-[var(--color-line)] bg-[var(--color-raised)] p-4 text-[11px] leading-relaxed text-[var(--color-ink-soft)]">
                {draft.rawText}
              </pre>
            ) : null}
          </div>

          <div className="card flex flex-wrap items-end justify-between gap-4 p-4">
            <div className="min-w-[200px] flex-1">
              <p className="mb-2 text-[12px] font-medium text-[var(--color-ink)]">{t("import.mergeStrategy")}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {([
                  { value: "merge", title: t("import.merge"), body: t("import.mergeBody") },
                  { value: "replace", title: t("import.replace"), body: t("import.reviewHint") },
                ] as Array<{ value: MergeStrategy; title: string; body: string }>).map((option) => (
                  <label
                    key={option.value}
                    className={cn(
                      "cursor-pointer rounded-lg border p-2.5 transition-colors",
                      strategy === option.value
                        ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/40"
                        : "border-[var(--color-line)] hover:border-[var(--color-line-strong)]",
                    )}
                  >
                    <span className="flex items-center gap-2 text-[12px] font-medium text-[var(--color-ink)]">
                      <input
                        type="radio"
                        name="merge-strategy"
                        checked={strategy === option.value}
                        onChange={() => setStrategy(option.value)}
                        className="accent-[var(--color-accent)]"
                      />
                      {option.title}
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <Button
              variant="primary"
              loading={busy === "saving"}
              icon={<CheckCircle2 size={14} />}
              onClick={() => void approve()}
              disabled={selected.size === 0}
            >
              {t("import.save")}
            </Button>
          </div>
        </div>
      ) : null}

      {step === "done" ? (
        <div className="card mx-auto max-w-xl p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-success-soft)] text-[var(--color-success)]">
            <CheckCircle2 size={26} />
          </div>
          <h2 className="serif-display text-[28px] text-[var(--color-ink)]">{t("import.saved")}</h2>
          <p className="mx-auto mt-2 max-w-md text-[12.5px] leading-relaxed text-[var(--color-muted)]">
            {t("profile.subtitle")}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button variant="primary" icon={<UserRound size={14} />} onClick={() => navigate("/profile")}>
              {t("nav.profile")}
            </Button>
            <Button variant="secondary" icon={<Sparkles size={14} />} onClick={() => navigate("/create")}>
              {t("nav.create")}
            </Button>
            <Button variant="ghost" icon={<UploadCloud size={14} />} onClick={reset}>
              {t("import.importAnother")}
            </Button>
          </div>
        </div>
      ) : null}

      {!profile ? (
        <EmptyState
          title={t("common.loading")}
          description={language === "ar" ? "جارٍ فتح ملفك المحلي…" : "Opening your local profile…"}
        />
      ) : null}
    </div>
  );
}

function ReviewCard({
  icon,
  title,
  count,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="card p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--color-ink)]">
          <span className="text-[var(--color-accent)]">{icon}</span>
          {title}
        </div>
        <span className="text-[10.5px] tabular-nums text-[var(--color-muted)]">{count}</span>
      </div>
      {children}
    </section>
  );
}
