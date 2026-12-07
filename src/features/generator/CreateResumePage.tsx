import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Save,
  ScanSearch,
  Sparkles,
  UserRound,
  Wand2,
} from "lucide-react";
import type { JobAnalysisResult } from "@/types/analysis";
import type { ResumeLanguage, TemplateId } from "@/types/resume";
import { useT, type TranslationKey } from "@/lib/i18n";
import { useProfileStore, profileReady } from "@/lib/store/profile";
import { useUIStore } from "@/lib/store/ui";
import { useAIStatusStore } from "@/lib/bootstrap";
import { toast } from "@/lib/store/toasts";
import { analyzeJob } from "@/lib/ai/tasks/analyzeJob";
import { generateResume, type GeneratedResume } from "@/lib/ai/tasks/generateResume";
import { describeAIError } from "@/lib/ai/client";
import { settingsRepository } from "@/lib/db/repositories/settings";
import { resumeRepository } from "@/lib/db/repositories/resumes";
import { activityRepository } from "@/lib/db/repositories/applications";
import { TEMPLATES } from "@/lib/resume/build";
import { PageHeader, Badge, EmptyState, ScoreRing, Segmented } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/Field";
import { TemplatePreview } from "@/features/shared/TemplatePreview";
import { ValidationPanel } from "@/features/shared/ValidationPanel";
import { generationError } from "@/features/shared/errors";
import { cn } from "@/lib/utils";

interface GeneratorLocationState {
  jobDescription?: string;
  targetRole?: string;
  company?: string;
  analysis?: JobAnalysisResult;
  templateId?: TemplateId;
}

export function CreateResumePage() {
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as GeneratorLocationState;
  const profile = useProfileStore((store) => store.profile);
  const interfaceLanguage = useUIStore((store) => store.language);
  const configured = useAIStatusStore((store) => store.configured);
  const refreshAI = useAIStatusStore((store) => store.refresh);
  const search = new URLSearchParams(location.search);

  const [jobDescription, setJobDescription] = useState(state.jobDescription ?? "");
  const [targetRole, setTargetRole] = useState(state.targetRole ?? "");
  const [company, setCompany] = useState(state.company ?? "");
  const [language, setLanguage] = useState<ResumeLanguage>(interfaceLanguage);
  const [templateId, setTemplateId] = useState<TemplateId>(
    state.templateId ?? (search.get("template") as TemplateId | null) ?? "ats-minimal",
  );
  const [length, setLength] = useState<"one" | "two" | "auto">("auto");
  const [customization, setCustomization] = useState("");
  const [consent, setConsent] = useState(false);
  const [aiConsentStored, setAiConsentStored] = useState(false);
  const [analysis, setAnalysis] = useState<JobAnalysisResult | null>(state.analysis ?? null);
  const [analyzing, setAnalyzing] = useState(false);
  const [generating, setGenerating] = useState<"ai" | "local" | null>(null);
  const [result, setResult] = useState<GeneratedResume | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    settingsRepository
      .getAI()
      .then((settings) => {
        setAiConsentStored(settings.sendProfileDataConsent);
        setConsent(settings.sendProfileDataConsent);
      })
      .catch(() => undefined);
  }, []);

  const templateName = (id: TemplateId) => t(`templates.${id}` as TranslationKey);
  const validProfile = profileReady(profile);
  const selectedTemplate = useMemo(
    () => TEMPLATES.find((item) => item.id === templateId) ?? TEMPLATES[0]!,
    [templateId],
  );

  const runAnalysis = async () => {
    if (!profile) return;
    if (jobDescription.trim().length < 30) {
      toast.error(t("analyzer.emptyDescription"));
      return;
    }
    setAnalyzing(true);
    try {
      const next = await analyzeJob({
        profile,
        jobDescription,
        language,
        mode: configured && consent ? "ai" : "local",
      });
      setAnalysis(next);
      if (!targetRole && next.analysis.jobTitle) setTargetRole(next.analysis.jobTitle);
      if (!company && next.analysis.company) setCompany(next.analysis.company);
      toast.success(t("analyzer.title"), next.engine === "ai" ? t("analyzer.aiEngine") : t("analyzer.localEngine"));
    } catch (reason) {
      toast.error(t("analyzer.title"), describeAIError(reason, t));
    } finally {
      setAnalyzing(false);
    }
  };

  const generate = async (forceLocal: boolean) => {
    if (!profile) return;
    if (!validProfile) {
      toast.error(t("generator.profileIncomplete"));
      return;
    }
    const wantsAI = Boolean(configured) && !forceLocal;
    if (wantsAI && !consent) {
      setError(t("generator.consentRequired"));
      return;
    }
    setError(null);
    setGenerating(forceLocal ? "local" : wantsAI ? "ai" : "local");
    try {
      if (wantsAI && consent && !aiConsentStored) {
        const settings = await settingsRepository.getAI();
        await settingsRepository.saveAI({ ...settings, sendProfileDataConsent: true });
        setAiConsentStored(true);
        await refreshAI();
      }
      const generated = await generateResume({
        profile,
        jobDescription,
        targetRole,
        company,
        language,
        length,
        customization,
        templateId,
        analysis,
        forceLocal,
      });
      setResult(generated);
      toast.success(t("generator.generated"), generated.engine === "ai" ? t("import.aiEngine") : t("generator.localTailor"));
    } catch (reason) {
      const message = describeAIError(reason, t);
      setError(message);
      toast.error(t(forceLocal ? "generator.aiFailed" : "generator.generated"), message);
    } finally {
      setGenerating(null);
    }
  };

  const save = async (openEditor: boolean) => {
    if (!profile || !result) return;
    setSaving(true);
    try {
      const title =
        [targetRole || analysis?.analysis.jobTitle, company || analysis?.analysis.company].filter(Boolean).join(" — ") ||
        t("generator.baseTitle");
      const created = await resumeRepository.create({
        profileId: profile.id,
        title,
        targetRole,
        company,
        language,
        document: result.document,
        style: { ...result.style, templateId },
      });
      await activityRepository
        .log({
          type: "resume",
          title,
          detail: t("generator.generated"),
          entityId: created.id,
        })
        .catch(() => undefined);
      toast.success(t("generator.savedResume"));
      if (openEditor) navigate(`/resumes/${created.id}`);
      else navigate("/resumes");
    } catch (reason) {
      toast.error(t("common.error"), generationError(reason, t));
    } finally {
      setSaving(false);
    }
  };

  if (!profile || !validProfile) {
    return (
      <div className="page">
        <PageHeader eyebrow={t("nav.create")} title={t("generator.title")} description={t("generator.subtitle")} />
        <EmptyState
          icon={<UserRound size={18} />}
          title={t("generator.profileIncomplete")}
          description={t("profile.subtitle")}
          action={
            <Button variant="primary" icon={<UserRound size={14} />} onClick={() => navigate("/profile")}>
              {t("nav.profile")}
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow={t("nav.create")}
        title={t("generator.title")}
        description={t("generator.subtitle")}
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<UserRound size={13} />}
            onClick={() => navigate("/profile")}
          >
            {t("profile.profileLabel")}: {profile.personal.fullName}
          </Button>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <section className="card p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="eyebrow">{t("generator.jobDescription")}</p>
                <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">{t("analyzer.scoreNote")}</p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                icon={analyzing ? <Loader2 size={13} className="animate-spin" /> : <ScanSearch size={13} />}
                disabled={analyzing}
                onClick={() => void runAnalysis()}
              >
                {analyzing ? t("analyzer.analyzing") : t("analyzer.analyze")}
              </Button>
            </div>
            <Textarea
              value={jobDescription}
              onChange={(event) => setJobDescription(event.target.value)}
              placeholder={t("generator.jobPlaceholder")}
              className="min-h-[160px]"
            />
          </section>

          <section className="card p-5">
            <p className="eyebrow mb-3">{t("generator.stepOptions")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("generator.targetRole")}>
                <Input
                  value={targetRole}
                  onChange={(event) => setTargetRole(event.target.value)}
                  placeholder={profile.personal.professionalTitle}
                />
              </Field>
              <Field label={t("generator.company")}>
                <Input value={company} onChange={(event) => setCompany(event.target.value)} />
              </Field>
              <Field label={t("generator.documentLanguage")}>
                <Select value={language} onChange={(event) => setLanguage(event.target.value as ResumeLanguage)}>
                  <option value="en">{t("common.english")}</option>
                  <option value="ar">{t("common.arabic")}</option>
                </Select>
              </Field>
              <Field label={t("generator.length")}>
                <Segmented
                  value={length}
                  onChange={setLength}
                  options={[
                    { value: "one", label: t("length.one") },
                    { value: "two", label: t("length.two") },
                    { value: "auto", label: t("length.auto") },
                  ]}
                  className="w-full"
                />
              </Field>
              <Field label={t("generator.format")} className="sm:col-span-2">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {TEMPLATES.map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => setTemplateId(template.id)}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-start text-[11.5px] transition-colors",
                        templateId === template.id
                          ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50 text-[var(--color-ink)]"
                          : "border-[var(--color-line)] text-[var(--color-ink-soft)] hover:border-[var(--color-line-strong)]",
                      )}
                    >
                      <span className="block font-medium">{templateName(template.id)}</span>
                      <span className="block text-[10px] text-[var(--color-muted)]">
                        {template.layout === "two-column" ? t("templates.twoColumn") : t("templates.singleColumn")}
                      </span>
                    </button>
                  ))}
                </div>
              </Field>
              <Field
                label={t("generator.customization")}
                hint={t("generator.customizationHint")}
                className="sm:col-span-2"
              >
                <Textarea
                  value={customization}
                  onChange={(event) => setCustomization(event.target.value)}
                  className="min-h-[64px]"
                />
              </Field>
            </div>

            {configured ? (
              <div className="mt-4 rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-3">
                <Checkbox
                  checked={consent}
                  onChange={setConsent}
                  label={t("generator.consent")}
                  description={t("ai.consentBody")}
                />
              </div>
            ) : (
              <p className="mt-4 rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] px-3 py-2 text-[11.5px] text-[var(--color-muted)]">
                {t("generator.localHint")}
              </p>
            )}

            {error ? (
              <p className="mt-3 rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-3 py-2 text-[11.5px] leading-snug text-[var(--color-danger)]">
                {error}
              </p>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                icon={generating === "ai" ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />}
                loading={generating === "ai"}
                disabled={Boolean(generating)}
                onClick={() => void generate(false)}
              >
                {generating === "ai" ? t("generator.generating") : t("generator.generate")}
              </Button>
              <Button
                variant="secondary"
                icon={generating === "local" ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                loading={generating === "local"}
                disabled={Boolean(generating)}
                onClick={() => void generate(true)}
              >
                {t("generator.localTailor")}
              </Button>
            </div>
          </section>

          {result ? (
            <section className="card p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <p className="eyebrow">{t("generator.stepResult")}</p>
                  <Badge tone={result.engine === "ai" ? "accent" : "neutral"}>
                    {result.engine === "ai" ? t("import.aiEngine") : t("generator.localTailor")}
                  </Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" icon={<Save size={13} />} loading={saving} onClick={() => void save(false)}>
                    {t("generator.save")}
                  </Button>
                  <Button variant="primary" size="sm" icon={<ArrowRight size={13} />} loading={saving} onClick={() => void save(true)}>
                    {t("generator.openEditor")}
                  </Button>
                </div>
              </div>
              <ValidationPanel report={result.validation} />
              {result.notes.length ? (
                <ul className="mt-3 list-inside list-disc space-y-1 text-[11px] text-[var(--color-muted)]">
                  {result.notes.slice(0, 5).map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_260px]">
                <div className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] p-4">
                  <TemplatePreview document={result.document} style={result.style} compact />
                </div>
                <div className="space-y-2.5">
                  {result.document.sections.slice(0, 8).map((section) => (
                    <div key={section.id} className="flex items-center justify-between rounded-lg bg-[var(--color-raised)] px-2.5 py-1.5">
                      <span className="truncate text-[11.5px] text-[var(--color-ink)]">{section.title}</span>
                      <span className="text-[10px] text-[var(--color-muted)]">
                        {section.type === "experience"
                          ? section.items.length
                          : section.type === "skills"
                            ? section.groups.reduce((sum, group) => sum + group.items.length, 0)
                            : section.type === "projects" || section.type === "education" || section.type === "certifications" || section.type === "languages"
                              ? section.items.length
                              : section.type === "summary"
                                ? section.text.split(/\s+/).filter(Boolean).length
                                : ""}
                      </span>
                    </div>
                  ))}
                  <p className="pt-1 text-[10.5px] leading-relaxed text-[var(--color-muted)]">{t("generator.validationPass")}</p>
                </div>
              </div>
            </section>
          ) : null}
        </div>

        <aside className="space-y-4">
          <section className="card p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="eyebrow">{t("analyzer.matchScore")}</p>
              <Badge tone={analysis?.engine === "ai" ? "accent" : "neutral"}>
                {analysis?.engine === "ai" ? t("import.aiEngine") : t("import.localEngine")}
              </Badge>
            </div>
            <div className="flex justify-center py-2">
              <ScoreRing score={analysis?.match.score ?? 0} label={t("analyzer.matchScore")} />
            </div>
            <p className="text-center text-[11px] leading-relaxed text-[var(--color-muted)]">
              {analysis?.match.summary || t("analyzer.noAnalysis")}
            </p>
            {analysis ? (
              <div className="mt-3 space-y-2">
                {analysis.analysis.requiredSkills.slice(0, 6).map((skill) => {
                  const matched = analysis.match.strengths.some((item) => item.label.toLowerCase() === skill.toLowerCase());
                  return (
                    <div key={skill} className="flex items-center gap-2 text-[11px]">
                      <CheckCircle2
                        size={12}
                        className={matched ? "text-[var(--color-success)]" : "text-[var(--color-line-strong)]"}
                      />
                      <span className={matched ? "text-[var(--color-ink)]" : "text-[var(--color-muted)]"}>{skill}</span>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>

          <section className="card p-5">
            <p className="eyebrow mb-2">{t("editor.template")}</p>
            <TemplatePreview
              document={
                result?.document ?? {
                  basics: {
                    fullName: profile.personal.fullName,
                    title: profile.personal.professionalTitle,
                    email: profile.personal.email,
                    phone: profile.personal.phone,
                    location: profile.personal.location,
                    links: [],
                  },
                  sections: [],
                  meta: {
                    language,
                    dir: language === "ar" ? "rtl" : "ltr",
                    targetRole,
                    company,
                    generatedAt: new Date().toISOString(),
                    source: "manual",
                    profileId: profile.id,
                  },
                }
              }
              style={{
                ...(result?.style ?? {
                  templateId,
                  fontFamily: "sans",
                  fontSize: 9.6,
                  lineHeight: 1.4,
                  sectionGap: 12,
                  pageMargin: 15,
                  accentColor: "#1d5c4a",
                  textColor: "#1b1f1d",
                  headingStyle: "underline",
                  headingCase: "upper",
                  showDivider: true,
                  density: "balanced",
                }),
                templateId,
              }}
              compact
            />
            <p className="mt-2 text-center text-[10.5px] text-[var(--color-muted)]">
              {templateName(templateId)} · {selectedTemplate.layout === "two-column" ? t("templates.twoColumn") : t("templates.singleColumn")}
            </p>
          </section>

          <section className="card p-4">
            <div className="flex items-start gap-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
              <FileText size={14} className="mt-0.5 shrink-0 text-[var(--color-accent)]" />
              <p>{t("generator.localHint")}</p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
