import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  Loader2,
  Plus,
  Save,
  ScanSearch,
  Trash2,
  Wand2,
} from "lucide-react";
import type {
  CertificationItem,
  EducationItem,
  ExperienceItem,
  LanguageItem,
  ProjectItem,
  Resume,
  ResumeSection,
  ResumeStyle,
  SectionType,
  SkillGroup,
  TemplateId,
} from "@/types/resume";
import { defaultResumeStyle } from "@/types/resume";
import { useT, type TranslationKey } from "@/lib/i18n";
import { useUIStore } from "@/lib/store/ui";
import { useProfileStore } from "@/lib/store/profile";
import { useAIStatusStore } from "@/lib/bootstrap";
import { useAsyncData } from "@/lib/hooks";
import { toast } from "@/lib/store/toasts";
import { newId } from "@/lib/db/helpers";
import { resumeRepository } from "@/lib/db/repositories/resumes";
import { rewriteSummary } from "@/lib/ai/tasks/generateResume";
import { describeAIError } from "@/lib/ai/client";
import { emptySection, styleForTemplate, TEMPLATES } from "@/lib/resume/build";
import { validateResumeDocument, type ValidationReport } from "@/lib/resume/validate";
import { renderResumePdf } from "@/lib/documents/pdf/render";
import { PageHeader, Badge, EmptyState, Segmented } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/Field";
import { ConfirmDialog } from "@/components/ui/Modal";
import { ValidationPanel } from "@/features/shared/ValidationPanel";
import { ExportDialog, defaultExportName } from "@/features/shared/ExportDialog";
import { cn } from "@/lib/utils";

const newExperience = (): ExperienceItem => ({
  id: newId("xexp"),
  company: "",
  role: "",
  location: "",
  startDate: "",
  endDate: "",
  current: false,
  bullets: [],
  technologies: [],
});

const newEducation = (): EducationItem => ({
  id: newId("xedu"),
  institution: "",
  qualification: "",
  field: "",
  location: "",
  startDate: "",
  endDate: "",
  detail: "",
});

const newProject = (): ProjectItem => ({
  id: newId("xproj"),
  name: "",
  role: "",
  description: "",
  technologies: [],
  bullets: [],
  url: "",
  repoUrl: "",
});

const newCertification = (): CertificationItem => ({
  id: newId("xcert"),
  name: "",
  issuer: "",
  date: "",
  url: "",
});

const newLanguage = (): LanguageItem => ({ id: newId("xlang"), name: "", level: "" });

const newGroup = (): SkillGroup => ({ id: newId("xgrp"), label: "", items: [] });

const sectionTypes: SectionType[] = [
  "summary",
  "experience",
  "skills",
  "projects",
  "education",
  "certifications",
  "languages",
  "custom",
];

export function EditorPage() {
  const t = useT();
  const navigate = useNavigate();
  const { id } = useParams();
  const language = useUIStore((state) => state.language);
  const profile = useProfileStore((state) => state.profile);
  const configured = useAIStatusStore((state) => state.configured);

  const { data, loading, error } = useAsyncData(
    async () => (id ? resumeRepository.get(id) : null),
    [id],
  );
  const [draft, setDraft] = useState<Resume | null>(null);
  const [tab, setTab] = useState<"content" | "design">("content");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rewriting, setRewriting] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ResumeSection | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [validation, setValidation] = useState<ValidationReport | null>(null);
  const previewRef = useRef<string | null>(null);

  useEffect(() => {
    if (data) {
      setDraft(data);
      setDirty(false);
      setExpanded((data.document.sections.find((section) => section.type === "summary") ?? data.document.sections[0])?.id ?? null);
    }
  }, [data]);

  useEffect(() => {
    if (!draft) return;
    setPreviewLoading(true);
    setPreviewError(null);
    let cancelled = false;
    const timer = setTimeout(() => {
      renderResumePdf(draft.document, draft.style)
        .then((blob) => {
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          if (previewRef.current) URL.revokeObjectURL(previewRef.current);
          previewRef.current = url;
          setPreviewUrl(url);
        })
        .catch((reason: unknown) => {
          if (!cancelled) setPreviewError(reason instanceof Error ? reason.message : t("common.error"));
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft?.document, draft?.style, t]);

  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const mutate = useCallback((updater: (current: Resume) => Resume) => {
    setDraft((current) => (current ? updater(current) : current));
    setDirty(true);
  }, []);

  const updateSection = useCallback(
    (sectionId: string, updater: (section: ResumeSection) => ResumeSection) => {
      mutate((current) => ({
        ...current,
        document: {
          ...current.document,
          sections: current.document.sections.map((section) => (section.id === sectionId ? updater(section) : section)),
        },
      }));
    },
    [mutate],
  );

  const updateDocBasics = useCallback(
    (patch: Partial<Resume["document"]["basics"]>) => {
      mutate((current) => ({
        ...current,
        document: { ...current.document, basics: { ...current.document.basics, ...patch } },
      }));
    },
    [mutate],
  );

  const save = useCallback(
    async (showToast = true) => {
      if (!draft) return;
      setSaving(true);
      try {
        const saved = await resumeRepository.save({
          ...draft,
          title: draft.title.trim() || draft.document.basics.fullName || t("common.untitled"),
          templateId: draft.style.templateId,
          language: draft.document.meta.language,
        });
        setDraft(saved);
        setDirty(false);
        if (showToast) toast.success(t("editor.saved"));
      } catch (reason) {
        toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
      } finally {
        setSaving(false);
      }
    },
    [draft, t],
  );

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [save]);

  const runRewrite = async () => {
    if (!draft) return;
    if (!profile) {
      toast.error(t("analyzer.noProfile"));
      return;
    }
    if (!configured) {
      toast.error(t("editor.rewriteNeedsAI"));
      return;
    }
    const summary = draft.document.sections.find((section) => section.type === "summary");
    if (!summary) return;
    setRewriting(true);
    try {
      const text = await rewriteSummary({ profile, document: draft.document });
      updateSection(summary.id, (section) => (section.type === "summary" ? { ...section, text } : section));
      toast.success(t("common.done"));
    } catch (reason) {
      toast.error(t("editor.rewriteNeedsAI"), describeAIError(reason, t));
    } finally {
      setRewriting(false);
    }
  };

  const checkFacts = () => {
    if (!draft || !profile) return;
    const report = validateResumeDocument(draft.document, profile, {
      allowTerms: [draft.targetRole, draft.company],
    });
    setValidation(report);
    if (report.ok) toast.success(t("validation.ok"));
    else toast.info(t("validation.warning"), t("validation.warningsCount", { count: report.warnings.length }));
  };

  const addSection = (type: SectionType) => {
    if (!draft) return;
    const section = emptySection(type, draft.document.meta.language);
    mutate((current) => ({
      ...current,
      document: { ...current.document, sections: [...current.document.sections, section] },
    }));
    setExpanded(section.id);
    setAddOpen(false);
  };

  const removeSection = () => {
    if (!removing) return;
    mutate((current) => ({
      ...current,
      document: {
        ...current.document,
        sections: current.document.sections.filter((section) => section.id !== removing.id),
      },
    }));
    setRemoving(null);
  };

  const moveSection = (sectionId: string, direction: -1 | 1) => {
    mutate((current) => {
      const sections = [...current.document.sections];
      const index = sections.findIndex((section) => section.id === sectionId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= sections.length) return current;
      const [item] = sections.splice(index, 1);
      if (!item) return current;
      sections.splice(target, 0, item);
      return { ...current, document: { ...current.document, sections } };
    });
  };

  const patchStyle = (patch: Partial<ResumeStyle>) => {
    mutate((current) => ({ ...current, style: { ...current.style, ...patch } }));
  };

  const applyTemplate = (templateId: TemplateId) => {
    mutate((current) => ({
      ...current,
      templateId,
      style: styleForTemplate(templateId, {
        fontSize: current.style.fontSize,
        lineHeight: current.style.lineHeight,
        pageMargin: current.style.pageMargin,
      }),
    }));
  };

  const templateName = (templateId: TemplateId) => t(`templates.${templateId}` as TranslationKey);
  const currentLanguage = draft?.document.meta.language ?? language;

  const usedTypes = useMemo(() => new Set(draft?.document.sections.map((section) => section.type) ?? []), [draft]);

  if (loading) {
    return (
      <div className="page">
        <div className="card flex h-64 items-center justify-center gap-2 text-[12px] text-[var(--color-muted)]">
          <Loader2 size={16} className="animate-spin" /> {t("common.loading")}
        </div>
      </div>
    );
  }

  if (error || !draft) {
    return (
      <div className="page">
        <EmptyState
          title={t("editor.notFound")}
          action={
            <Button variant="secondary" onClick={() => navigate("/resumes")}>
              {t("editor.back")}
            </Button>
          }
        />
      </div>
    );
  }

  const basics = draft.document.basics;

  return (
    <div className="page">
      <PageHeader
        eyebrow={t("nav.resumes")}
        title={t("editor.title")}
        description={[draft.company, draft.targetRole].filter(Boolean).join(" · ") || t("editor.preview")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => navigate("/resumes")}>
              {t("editor.back")}
            </Button>
            {dirty ? (
              <Badge tone="warning">{t("editor.unsaved")}</Badge>
            ) : (
              <Badge tone="success">
                <CheckCircle2 size={11} /> {t("editor.saved")}
              </Badge>
            )}
            <Button size="sm" variant="secondary" icon={<ScanSearch size={13} />} onClick={checkFacts}>
              {t("editor.validate")}
            </Button>
            <Button size="sm" variant="secondary" icon={<Download size={13} />} onClick={() => setExportOpen(true)}>
              {t("editor.exportPdf")}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              loading={saving}
              onClick={() => void save()}
            >
              {saving ? t("common.saving") : t("common.save")}
            </Button>
          </div>
        }
      />

      {validation ? <ValidationPanel report={validation} className="mb-4" /> : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(340px,44%)]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: "content", label: t("editor.content") },
                { value: "design", label: t("editor.design") },
              ]}
            />
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" icon={<Plus size={12} />} onClick={() => setAddOpen((value) => !value)}>
                {t("editor.addSection")}
              </Button>
            </div>
          </div>

          {addOpen ? (
            <div className="card mb-3 flex flex-wrap gap-1.5 p-3">
              {sectionTypes
                .filter((type) => type === "custom" || !usedTypes.has(type))
                .map((type) => (
                  <Button key={type} size="sm" variant="secondary" onClick={() => addSection(type)}>
                    {t(
                      type === "summary"
                        ? "profile.summary"
                        : type === "experience"
                          ? "profile.experience"
                          : type === "education"
                            ? "profile.education"
                            : type === "skills"
                              ? "profile.skills"
                              : type === "projects"
                                ? "profile.projects"
                                : type === "certifications"
                                  ? "profile.certifications"
                                  : type === "languages"
                                    ? "profile.languages"
                                    : "editor.customSection",
                    )}
                  </Button>
                ))}
            </div>
          ) : null}

          {tab === "content" ? (
            <div className="space-y-3">
              <section className="card p-4">
                <p className="eyebrow mb-2">{t("editor.basics")}</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <Field label={t("editor.titleLabel")} className="sm:col-span-2">
                    <Input
                      value={draft.title}
                      onChange={(event) => mutate((current) => ({ ...current, title: event.target.value }))}
                    />
                  </Field>
                  <Field label={t("profile.fullName")}>
                    <Input value={basics.fullName} onChange={(event) => updateDocBasics({ fullName: event.target.value })} />
                  </Field>
                  <Field label={t("profile.professionalTitle")}>
                    <Input value={basics.title} onChange={(event) => updateDocBasics({ title: event.target.value })} />
                  </Field>
                  <Field label={t("profile.email")}>
                    <Input value={basics.email} onChange={(event) => updateDocBasics({ email: event.target.value })} />
                  </Field>
                  <Field label={t("profile.phone")}>
                    <Input value={basics.phone} onChange={(event) => updateDocBasics({ phone: event.target.value })} />
                  </Field>
                  <Field label={t("profile.location")} className="sm:col-span-2">
                    <Input value={basics.location} onChange={(event) => updateDocBasics({ location: event.target.value })} />
                  </Field>
                </div>
                <div className="mt-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="label mb-0">{t("editor.links")}</p>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Plus size={11} />}
                      onClick={() =>
                        updateDocBasics({ links: [...basics.links, { label: "", url: "" }] })
                      }
                    >
                      {t("editor.addLink")}
                    </Button>
                  </div>
                  <div className="space-y-1.5">
                    {basics.links.map((link, index) => (
                      <div key={index} className="flex gap-1.5">
                        <Input
                          value={link.label}
                          placeholder={t("common.title")}
                          className="w-1/3"
                          onChange={(event) =>
                            updateDocBasics({
                              links: basics.links.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, label: event.target.value } : item,
                              ),
                            })
                          }
                        />
                        <Input
                          value={link.url}
                          placeholder="https://"
                          dir="ltr"
                          onChange={(event) =>
                            updateDocBasics({
                              links: basics.links.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, url: event.target.value } : item,
                              ),
                            })
                          }
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-[var(--color-danger)]"
                          onClick={() => updateDocBasics({ links: basics.links.filter((_, itemIndex) => itemIndex !== index) })}
                          aria-label={t("common.remove")}
                        >
                          <Trash2 size={12} />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {draft.document.sections.map((section, index) => (
                <section key={section.id} className="card overflow-hidden">
                  <div className="flex items-center gap-1.5 border-b border-[var(--color-line)] px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setExpanded((value) => (value === section.id ? null : section.id))}
                      className="flex min-w-0 flex-1 items-center gap-2 text-start"
                      aria-expanded={expanded === section.id}
                    >
                      {expanded === section.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      <span className="truncate text-[12.5px] font-medium text-[var(--color-ink)]">{section.title}</span>
                      <Badge tone="outline">{section.type}</Badge>
                      {!section.visible ? <Badge tone="neutral">{t("editor.hidden")}</Badge> : null}
                    </button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => moveSection(section.id, -1)}
                      disabled={index === 0}
                      aria-label={t("common.moveUp")}
                    >
                      <ChevronUp size={13} />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => moveSection(section.id, 1)}
                      disabled={index === draft.document.sections.length - 1}
                      aria-label={t("common.moveDown")}
                    >
                      <ChevronDown size={13} />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => updateSection(section.id, (item) => ({ ...item, visible: !item.visible }))}
                      aria-label={section.visible ? t("editor.visible") : t("editor.hidden")}
                    >
                      {section.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-[var(--color-danger)]"
                      onClick={() => setRemoving(section)}
                      aria-label={t("editor.removeSection")}
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>

                  {expanded === section.id ? (
                    <div className="p-3">
                      <Field label={t("editor.heading")} className="mb-3">
                        <Input
                          value={section.title}
                          onChange={(event) =>
                            updateSection(section.id, (item) => ({ ...item, title: event.target.value }))
                          }
                        />
                      </Field>

                      {section.type === "summary" ? (
                        <div>
                          <Textarea
                            value={section.text}
                            onChange={(event) =>
                              updateSection(section.id, (item) =>
                                item.type === "summary" ? { ...item, text: event.target.value } : item,
                              )
                            }
                            className="min-h-[110px]"
                          />
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={rewriting ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                              loading={rewriting}
                              onClick={() => void runRewrite()}
                            >
                              {rewriting ? t("editor.rewriting") : t("editor.regenerateSummary")}
                            </Button>
                            <span className="text-[10.5px] text-[var(--color-muted)]">{t("editor.rewritePreserve")}</span>
                          </div>
                        </div>
                      ) : null}

                      {section.type === "custom" ? (
                        <Textarea
                          value={section.content}
                          onChange={(event) =>
                            updateSection(section.id, (item) =>
                              item.type === "custom" ? { ...item, content: event.target.value } : item,
                            )
                          }
                          className="min-h-[120px]"
                        />
                      ) : null}

                      {section.type === "experience" ? (
                        <div className="space-y-3">
                          {section.items.map((item, itemIndex) => (
                            <div key={item.id} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-3">
                              <div className="mb-2 flex items-center justify-between">
                                <span className="text-[10.5px] uppercase tracking-wide text-[var(--color-muted)]">
                                  #{itemIndex + 1}
                                </span>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="text-[var(--color-danger)]"
                                  onClick={() =>
                                    updateSection(section.id, (current) =>
                                      current.type === "experience"
                                        ? { ...current, items: current.items.filter((entry) => entry.id !== item.id) }
                                        : current,
                                    )
                                  }
                                  aria-label={t("editor.removeItem")}
                                >
                                  <Trash2 size={12} />
                                </Button>
                              </div>
                              <div className="grid gap-2 sm:grid-cols-2">
                                <Field label={t("profile.jobTitle")}>
                                  <Input
                                    value={item.role}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "experience"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, role: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <Field label={t("profile.company")}>
                                  <Input
                                    value={item.company}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "experience"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, company: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <Field label={t("profile.location")}>
                                  <Input
                                    value={item.location}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "experience"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, location: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <div className="grid grid-cols-2 gap-2">
                                  <Field label={t("profile.startDate")}>
                                    <Input
                                      type="month"
                                      value={item.startDate}
                                      onChange={(event) =>
                                        updateSection(section.id, (current) =>
                                          current.type === "experience"
                                            ? {
                                                ...current,
                                                items: current.items.map((entry) =>
                                                  entry.id === item.id ? { ...entry, startDate: event.target.value } : entry,
                                                ),
                                              }
                                            : current,
                                        )
                                      }
                                    />
                                  </Field>
                                  <Field label={t("profile.endDate")}>
                                    <Input
                                      type="month"
                                      value={item.endDate}
                                      disabled={item.current}
                                      onChange={(event) =>
                                        updateSection(section.id, (current) =>
                                          current.type === "experience"
                                            ? {
                                                ...current,
                                                items: current.items.map((entry) =>
                                                  entry.id === item.id ? { ...entry, endDate: event.target.value } : entry,
                                                ),
                                              }
                                            : current,
                                        )
                                      }
                                    />
                                  </Field>
                                </div>
                              </div>
                              <div className="mt-1.5">
                                <Checkbox
                                  checked={item.current}
                                  label={t("profile.current")}
                                  onChange={(checked) =>
                                    updateSection(section.id, (current) =>
                                      current.type === "experience"
                                        ? {
                                            ...current,
                                            items: current.items.map((entry) =>
                                              entry.id === item.id ? { ...entry, current: checked } : entry,
                                            ),
                                          }
                                        : current,
                                    )
                                  }
                                />
                              </div>
                              <Field label={t("editor.bullets")} hint={t("profile.bulletPlaceholder")} className="mt-2">
                                <Textarea
                                  value={item.bullets.join("\n")}
                                  onChange={(event) =>
                                    updateSection(section.id, (current) =>
                                      current.type === "experience"
                                        ? {
                                            ...current,
                                            items: current.items.map((entry) =>
                                              entry.id === item.id
                                                ? { ...entry, bullets: event.target.value.split("\n") }
                                                : entry,
                                            ),
                                          }
                                        : current,
                                    )
                                  }
                                  className="min-h-[76px] font-mono text-[11.5px]"
                                />
                              </Field>
                              <Field label={t("profile.technologies")} className="mt-2">
                                <Input
                                  value={item.technologies.join(", ")}
                                  onChange={(event) =>
                                    updateSection(section.id, (current) =>
                                      current.type === "experience"
                                        ? {
                                            ...current,
                                            items: current.items.map((entry) =>
                                              entry.id === item.id
                                                ? {
                                                    ...entry,
                                                    technologies: event.target.value.split(",").map((value) => value.trim()),
                                                  }
                                                : entry,
                                            ),
                                          }
                                        : current,
                                    )
                                  }
                                />
                              </Field>
                            </div>
                          ))}
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<Plus size={12} />}
                            onClick={() =>
                              updateSection(section.id, (current) =>
                                current.type === "experience" ? { ...current, items: [...current.items, newExperience()] } : current,
                              )
                            }
                          >
                            {t("editor.addItem")}
                          </Button>
                        </div>
                      ) : null}

                      {section.type === "education" ? (
                        <div className="space-y-3">
                          {section.items.map((item) => (
                            <div key={item.id} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-3">
                              <div className="mb-2 flex justify-end">
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="text-[var(--color-danger)]"
                                  aria-label={t("editor.removeItem")}
                                  onClick={() =>
                                    updateSection(section.id, (current) =>
                                      current.type === "education"
                                        ? { ...current, items: current.items.filter((entry) => entry.id !== item.id) }
                                        : current,
                                    )
                                  }
                                >
                                  <Trash2 size={12} />
                                </Button>
                              </div>
                              <div className="grid gap-2 sm:grid-cols-2">
                                {(
                                  [
                                    ["institution", "profile.institution"],
                                    ["qualification", "profile.qualification"],
                                    ["field", "profile.fieldOfStudy"],
                                    ["location", "profile.location"],
                                  ] as Array<[keyof EducationItem, TranslationKey]>
                                ).map(([key, label]) => (
                                  <Field key={String(key)} label={t(label)}>
                                    <Input
                                      value={String(item[key] ?? "")}
                                      onChange={(event) =>
                                        updateSection(section.id, (current) =>
                                          current.type === "education"
                                            ? {
                                                ...current,
                                                items: current.items.map((entry) =>
                                                  entry.id === item.id ? { ...entry, [key]: event.target.value } : entry,
                                                ),
                                              }
                                            : current,
                                        )
                                      }
                                    />
                                  </Field>
                                ))}
                                <Field label={t("profile.startDate")}>
                                  <Input
                                    type="month"
                                    value={item.startDate}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "education"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, startDate: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <Field label={t("profile.endDate")}>
                                  <Input
                                    type="month"
                                    value={item.endDate}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "education"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, endDate: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <Field label={t("profile.description")} className="sm:col-span-2">
                                  <Textarea
                                    value={item.detail}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "education"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, detail: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                              </div>
                            </div>
                          ))}
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<Plus size={12} />}
                            onClick={() =>
                              updateSection(section.id, (current) =>
                                current.type === "education" ? { ...current, items: [...current.items, newEducation()] } : current,
                              )
                            }
                          >
                            {t("editor.addItem")}
                          </Button>
                        </div>
                      ) : null}

                      {section.type === "skills" ? (
                        <div className="space-y-2">
                          {section.groups.map((group) => (
                            <div key={group.id} className="flex items-end gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-2.5">
                              <Field label={t("profile.category")} className="w-1/3">
                                <Input
                                  value={group.label}
                                  onChange={(event) =>
                                    updateSection(section.id, (current) =>
                                      current.type === "skills"
                                        ? {
                                            ...current,
                                            groups: current.groups.map((entry) =>
                                              entry.id === group.id ? { ...entry, label: event.target.value } : entry,
                                            ),
                                          }
                                        : current,
                                    )
                                  }
                                />
                              </Field>
                              <Field label={t("profile.skills")} className="flex-1">
                                <Input
                                  value={group.items.join(", ")}
                                  onChange={(event) =>
                                    updateSection(section.id, (current) =>
                                      current.type === "skills"
                                        ? {
                                            ...current,
                                            groups: current.groups.map((entry) =>
                                              entry.id === group.id
                                                ? { ...entry, items: event.target.value.split(",").map((value) => value.trim()) }
                                                : entry,
                                            ),
                                          }
                                        : current,
                                    )
                                  }
                                />
                              </Field>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="mb-0.5 text-[var(--color-danger)]"
                                aria-label={t("editor.removeItem")}
                                onClick={() =>
                                  updateSection(section.id, (current) =>
                                    current.type === "skills"
                                      ? { ...current, groups: current.groups.filter((entry) => entry.id !== group.id) }
                                      : current,
                                  )
                                }
                              >
                                <Trash2 size={12} />
                              </Button>
                            </div>
                          ))}
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<Plus size={12} />}
                            onClick={() =>
                              updateSection(section.id, (current) =>
                                current.type === "skills" ? { ...current, groups: [...current.groups, newGroup()] } : current,
                              )
                            }
                          >
                            {t("editor.addItem")}
                          </Button>
                        </div>
                      ) : null}

                      {section.type === "projects" ? (
                        <div className="space-y-3">
                          {section.items.map((item) => (
                            <div key={item.id} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-3">
                              <div className="mb-2 flex justify-end">
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="text-[var(--color-danger)]"
                                  aria-label={t("editor.removeItem")}
                                  onClick={() =>
                                    updateSection(section.id, (current) =>
                                      current.type === "projects"
                                        ? { ...current, items: current.items.filter((entry) => entry.id !== item.id) }
                                        : current,
                                    )
                                  }
                                >
                                  <Trash2 size={12} />
                                </Button>
                              </div>
                              <div className="grid gap-2 sm:grid-cols-2">
                                <Field label={t("profile.projectName")}>
                                  <Input
                                    value={item.name}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "projects"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, name: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <Field label={t("profile.role")}>
                                  <Input
                                    value={item.role}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "projects"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, role: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <Field label={t("profile.projectUrl")}>
                                  <Input
                                    dir="ltr"
                                    value={item.url}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "projects"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, url: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <Field label={t("profile.repoUrl")}>
                                  <Input
                                    dir="ltr"
                                    value={item.repoUrl}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "projects"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, repoUrl: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <Field label={t("profile.description")} className="sm:col-span-2">
                                  <Textarea
                                    value={item.description}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "projects"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, description: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <Field label={t("editor.bullets")} className="sm:col-span-2">
                                  <Textarea
                                    value={item.bullets.join("\n")}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "projects"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id
                                                  ? { ...entry, bullets: event.target.value.split("\n") }
                                                  : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                                <Field label={t("profile.technologies")} className="sm:col-span-2">
                                  <Input
                                    value={item.technologies.join(", ")}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "projects"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id
                                                  ? {
                                                      ...entry,
                                                      technologies: event.target.value.split(",").map((value) => value.trim()),
                                                    }
                                                  : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                              </div>
                            </div>
                          ))}
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<Plus size={12} />}
                            onClick={() =>
                              updateSection(section.id, (current) =>
                                current.type === "projects" ? { ...current, items: [...current.items, newProject()] } : current,
                              )
                            }
                          >
                            {t("editor.addItem")}
                          </Button>
                        </div>
                      ) : null}

                      {section.type === "certifications" ? (
                        <div className="space-y-2">
                          {section.items.map((item) => (
                            <div key={item.id} className="grid gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-2.5 sm:grid-cols-2">
                              {(
                                [
                                  ["name", "profile.skillName"],
                                  ["issuer", "profile.issuer"],
                                  ["date", "profile.issueDate"],
                                  ["url", "profile.credentialUrl"],
                                ] as Array<[keyof CertificationItem, TranslationKey]>
                              ).map(([key, label]) => (
                                <Field key={String(key)} label={t(label)}>
                                  <Input
                                    value={String(item[key] ?? "")}
                                    onChange={(event) =>
                                      updateSection(section.id, (current) =>
                                        current.type === "certifications"
                                          ? {
                                              ...current,
                                              items: current.items.map((entry) =>
                                                entry.id === item.id ? { ...entry, [key]: event.target.value } : entry,
                                              ),
                                            }
                                          : current,
                                      )
                                    }
                                  />
                                </Field>
                              ))}
                              <div className="sm:col-span-2 flex justify-end">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-[var(--color-danger)]"
                                  icon={<Trash2 size={12} />}
                                  onClick={() =>
                                    updateSection(section.id, (current) =>
                                      current.type === "certifications"
                                        ? { ...current, items: current.items.filter((entry) => entry.id !== item.id) }
                                        : current,
                                    )
                                  }
                                >
                                  {t("editor.removeItem")}
                                </Button>
                              </div>
                            </div>
                          ))}
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<Plus size={12} />}
                            onClick={() =>
                              updateSection(section.id, (current) =>
                                current.type === "certifications"
                                  ? { ...current, items: [...current.items, newCertification()] }
                                  : current,
                              )
                            }
                          >
                            {t("editor.addItem")}
                          </Button>
                        </div>
                      ) : null}

                      {section.type === "languages" ? (
                        <div className="space-y-2">
                          {section.items.map((item) => (
                            <div key={item.id} className="flex items-end gap-2">
                              <Field label={t("profile.languageName")} className="flex-1">
                                <Input
                                  value={item.name}
                                  onChange={(event) =>
                                    updateSection(section.id, (current) =>
                                      current.type === "languages"
                                        ? {
                                            ...current,
                                            items: current.items.map((entry) =>
                                              entry.id === item.id ? { ...entry, name: event.target.value } : entry,
                                            ),
                                          }
                                        : current,
                                    )
                                  }
                                />
                              </Field>
                              <Field label={t("profile.proficiency")} className="flex-1">
                                <Input
                                  value={item.level}
                                  onChange={(event) =>
                                    updateSection(section.id, (current) =>
                                      current.type === "languages"
                                        ? {
                                            ...current,
                                            items: current.items.map((entry) =>
                                              entry.id === item.id ? { ...entry, level: event.target.value } : entry,
                                            ),
                                          }
                                        : current,
                                    )
                                  }
                                />
                              </Field>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="mb-0.5 text-[var(--color-danger)]"
                                aria-label={t("editor.removeItem")}
                                onClick={() =>
                                  updateSection(section.id, (current) =>
                                    current.type === "languages"
                                      ? { ...current, items: current.items.filter((entry) => entry.id !== item.id) }
                                      : current,
                                  )
                                }
                              >
                                <Trash2 size={12} />
                              </Button>
                            </div>
                          ))}
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<Plus size={12} />}
                            onClick={() =>
                              updateSection(section.id, (current) =>
                                current.type === "languages" ? { ...current, items: [...current.items, newLanguage()] } : current,
                              )
                            }
                          >
                            {t("editor.addItem")}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <section className="card p-4">
                <p className="eyebrow mb-2">{t("editor.template")}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {TEMPLATES.map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => applyTemplate(template.id)}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-start transition-colors",
                        draft.style.templateId === template.id
                          ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
                          : "border-[var(--color-line)] hover:border-[var(--color-line-strong)]",
                      )}
                    >
                      <span className="block text-[12px] font-medium text-[var(--color-ink)]">{templateName(template.id)}</span>
                      <span className="block text-[10px] text-[var(--color-muted)]">
                        {template.layout === "two-column" ? t("templates.twoColumn") : t("templates.singleColumn")}
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="card p-4">
                <p className="eyebrow mb-3">{t("editor.font")}</p>
                <div className="space-y-3">
                  <Field label={t("editor.font")}>
                    <Segmented
                      value={draft.style.fontFamily}
                      onChange={(value) => patchStyle({ fontFamily: value })}
                      options={[
                        { value: "sans", label: t("editor.fontSans") },
                        { value: "serif", label: t("editor.fontSerif") },
                        { value: "mono", label: t("editor.fontMono") },
                      ]}
                      className="w-full"
                    />
                  </Field>
                  <RangeField
                    label={t("editor.fontSize")}
                    value={draft.style.fontSize}
                    min={8}
                    max={12}
                    step={0.1}
                    suffix="pt"
                    onChange={(value) => patchStyle({ fontSize: value })}
                  />
                  <RangeField
                    label={t("editor.lineHeight")}
                    value={draft.style.lineHeight}
                    min={1.2}
                    max={1.8}
                    step={0.05}
                    suffix="×"
                    onChange={(value) => patchStyle({ lineHeight: value })}
                  />
                  <RangeField
                    label={t("editor.spacing")}
                    value={draft.style.sectionGap}
                    min={6}
                    max={20}
                    step={1}
                    suffix="pt"
                    onChange={(value) => patchStyle({ sectionGap: value })}
                  />
                  <RangeField
                    label={t("editor.margins")}
                    value={draft.style.pageMargin}
                    min={10}
                    max={26}
                    step={1}
                    suffix="mm"
                    onChange={(value) => patchStyle({ pageMargin: value })}
                  />
                </div>
              </section>

              <section className="card p-4">
                <p className="eyebrow mb-3">{t("editor.headingStyle")}</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <Field label={t("editor.accent")}>
                    <div className="flex gap-1.5">
                      <input
                        type="color"
                        value={draft.style.accentColor}
                        onChange={(event) => patchStyle({ accentColor: event.target.value })}
                        className="h-9 w-10 cursor-pointer rounded-md border border-[var(--color-line)] bg-transparent p-0.5"
                        aria-label={t("editor.accent")}
                      />
                      <Input
                        value={draft.style.accentColor}
                        dir="ltr"
                        onChange={(event) => patchStyle({ accentColor: event.target.value })}
                      />
                    </div>
                  </Field>
                  <Field label={t("editor.textColor")}>
                    <div className="flex gap-1.5">
                      <input
                        type="color"
                        value={draft.style.textColor}
                        onChange={(event) => patchStyle({ textColor: event.target.value })}
                        className="h-9 w-10 cursor-pointer rounded-md border border-[var(--color-line)] bg-transparent p-0.5"
                        aria-label={t("editor.textColor")}
                      />
                      <Input
                        value={draft.style.textColor}
                        dir="ltr"
                        onChange={(event) => patchStyle({ textColor: event.target.value })}
                      />
                    </div>
                  </Field>
                  <Field label={t("editor.headingStyle")}>
                    <Select
                      value={draft.style.headingStyle}
                      onChange={(event) => patchStyle({ headingStyle: event.target.value as ResumeStyle["headingStyle"] })}
                    >
                      <option value="plain">Plain</option>
                      <option value="underline">Underline</option>
                      <option value="accent-bar">Accent bar</option>
                      <option value="boxed">Boxed</option>
                    </Select>
                  </Field>
                  <Field label={t("editor.headingCase")}>
                    <Select
                      value={draft.style.headingCase}
                      onChange={(event) => patchStyle({ headingCase: event.target.value as ResumeStyle["headingCase"] })}
                    >
                      <option value="none">{t("editor.headingNormal")}</option>
                      <option value="upper">{t("editor.headingUpper")}</option>
                    </Select>
                  </Field>
                  <Field label={t("editor.density")}>
                    <Segmented
                      value={draft.style.density}
                      onChange={(value) => patchStyle({ density: value })}
                      options={[
                        { value: "compact", label: t("editor.densityCompact") },
                        { value: "balanced", label: t("editor.densityBalanced") },
                        { value: "airy", label: t("editor.densityAiry") },
                      ]}
                      className="w-full"
                    />
                  </Field>
                  <div className="flex items-end">
                    <Checkbox
                      checked={draft.style.showDivider}
                      onChange={(checked) => patchStyle({ showDivider: checked })}
                      label={t("editor.divider")}
                    />
                  </div>
                </div>
                <div className="mt-3 border-t border-[var(--color-line)] pt-3">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<GripVertical size={12} />}
                    onClick={() =>
                      mutate((current) => ({
                        ...current,
                        style: { ...defaultResumeStyle, templateId: current.style.templateId },
                      }))
                    }
                  >
                    {t("editor.reset")}
                  </Button>
                </div>
              </section>
            </div>
          )}
        </div>

        <aside className="min-w-0 xl:sticky xl:top-[68px] xl:self-start">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] px-3 py-2">
              <div className="flex items-center gap-2">
                <p className="eyebrow mb-0">{t("editor.preview")}</p>
                {previewLoading ? <Loader2 size={12} className="animate-spin text-[var(--color-muted)]" /> : null}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="outline">{currentLanguage === "ar" ? t("common.arabic") : t("common.english")}</Badge>
                <Badge tone="outline">{templateName(draft.style.templateId)}</Badge>
              </div>
            </div>
            <div className="bg-[var(--color-canvas)] p-3">
              {previewError ? (
                <div className="flex h-[420px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--color-danger)]/40 p-4 text-center">
                  <p className="text-[12px] font-medium text-[var(--color-danger)]">{t("export.failed")}</p>
                  <p className="max-w-xs text-[11px] text-[var(--color-muted)]">{previewError}</p>
                </div>
              ) : previewUrl ? (
                <iframe
                  title={t("editor.preview")}
                  src={previewUrl}
                  className="h-[calc(100vh-210px)] min-h-[520px] w-full rounded-lg border border-[var(--color-line)] bg-white"
                />
              ) : (
                <div className="skeleton h-[520px] w-full rounded-lg" />
              )}
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between px-1 text-[10.5px] text-[var(--color-muted)]">
            <span>{t("editor.saved")} · {draft.document.sections.filter((section) => section.visible).length}</span>
            <span>
              {draft.document.meta.source === "ai" ? t("import.aiEngine") : draft.document.meta.source === "local" ? t("import.localEngine") : t("editor.content")}
            </span>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(removing)}
        title={t("editor.removeSection")}
        description={t("editor.confirmRemove")}
        confirmLabel={t("common.remove")}
        cancelLabel={t("common.cancel")}
        onConfirm={removeSection}
        onClose={() => setRemoving(null)}
      />

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        kind="resume"
        document={draft.document}
        style={draft.style}
        defaultName={defaultExportName({
          kind: "resume",
          fullName: draft.document.basics.fullName,
          targetRole: draft.targetRole,
          company: draft.company,
        })}
      />
    </div>
  );
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="label mb-0">{label}</span>
        <span className="text-[10.5px] tabular-nums text-[var(--color-muted)]">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1.5 w-full cursor-pointer accent-[var(--color-accent)]"
      />
    </div>
  );
}
