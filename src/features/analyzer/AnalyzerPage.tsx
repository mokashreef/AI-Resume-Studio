import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  Cloud,
  Cpu,
  Loader2,
  ScanSearch,
  Sparkles,
  Target,
  XCircle,
} from "lucide-react";
import type { AIProvider } from "@/types/ai";
import type { JobAnalysisResult } from "@/types/analysis";
import { useT } from "@/lib/i18n";
import { useProfileStore } from "@/lib/store/profile";
import { useUIStore } from "@/lib/store/ui";
import { useAIStatusStore } from "@/lib/bootstrap";
import { toast } from "@/lib/store/toasts";
import { analyzeJob } from "@/lib/ai/tasks/analyzeJob";
import { describeAIError, isAIConfigured } from "@/lib/ai/client";
import {
  buildProviderChain,
  chainSendsDataOffDevice,
  preferredProviderId,
  taskModelFor,
} from "@/lib/ai/selection";
import { settingsRepository } from "@/lib/db/repositories/settings";
import { aiProviderRepository } from "@/lib/db/repositories/aiProviders";
import { applicationRepository, activityRepository } from "@/lib/db/repositories/applications";
import { PageHeader, Badge, EmptyState, ScoreRing, Segmented } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import { cn } from "@/lib/utils";

export function AnalyzerPage() {
  const t = useT();
  const navigate = useNavigate();
  const profile = useProfileStore((state) => state.profile);
  const language = useUIStore((state) => state.language);
  const refreshAIStatus = useAIStatusStore((state) => state.refresh);
  const initializedMode = useRef(false);

  const [jobDescription, setJobDescription] = useState("");
  const [result, setResult] = useState<JobAnalysisResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<"ai" | "local">("local");
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; consent: boolean; loading: boolean }>({
    configured: false,
    consent: false,
    loading: true,
  });
  const [route, setRoute] = useState<{ provider: AIProvider; model: string } | null>(null);

  // The AI status store is per-tab. Re-read the database on mount and whenever
  // the tab becomes visible so a provider added in AI settings is never
  // ignored (or falsely implied) on this page.
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [configured, settings, providers] = await Promise.all([
          isAIConfigured(),
          settingsRepository.getAI(),
          aiProviderRepository.list(),
        ]);
        if (!active) return;
        const providerId = preferredProviderId("job-analysis", settings);
        const provider =
          providers.find((item) => item.id === providerId) ??
          providers.find((item) => item.isDefault) ??
          providers[0] ??
          null;
        const needsConsent = chainSendsDataOffDevice(
          buildProviderChain("job-analysis", settings, providers),
        );
        const consentReady = !needsConsent || settings.sendProfileDataConsent;
        setAiStatus({ configured, consent: consentReady, loading: false });
        setRoute(provider ? { provider, model: taskModelFor("job-analysis", settings, provider) } : null);
        if (!initializedMode.current) {
          setMode(configured && consentReady ? "ai" : "local");
          initializedMode.current = true;
        }
        await refreshAIStatus();
      } catch {
        if (active) setAiStatus({ configured: false, consent: false, loading: false });
      }
    };
    void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshAIStatus]);

  const run = async () => {
    if (!profile) return;
    if (jobDescription.trim().length < 20) {
      toast.error(t("analyzer.emptyDescription"));
      return;
    }
    if (mode === "ai" && !aiStatus.configured) {
      toast.error(t("analyzer.aiNotConfigured"));
      return;
    }
    if (mode === "ai" && !aiStatus.consent) {
      toast.error(t("analyzer.consentRequired"));
      return;
    }
    setAnalyzing(true);
    setResult(null);
    try {
      const next = await analyzeJob({ profile, jobDescription, language, mode });
      setResult(next);
      if (next.match.score > 0) {
        const detail =
          next.engine === "ai"
            ? [t("analyzer.aiEngine"), next.provenance?.providerName, next.provenance?.model]
                .filter(Boolean)
                .join(" · ")
            : t("analyzer.localEngine");
        toast.success(t("analyzer.title"), detail);
      }
    } catch (reason) {
      toast.error(t("analyzer.title"), describeAIError(reason, t));
    } finally {
      setAnalyzing(false);
    }
  };

  const track = async () => {
    if (!result) return;
    setSaving(true);
    try {
      await applicationRepository.create({
        company: result.analysis.company,
        position: result.analysis.jobTitle,
        jobDescription,
        status: "interested",
      });
      await activityRepository
        .log({
          type: "analysis",
          title: result.analysis.jobTitle || t("analyzer.title"),
          detail: result.analysis.company,
          entityId: null,
        })
        .catch(() => undefined);
      toast.success(t("analyzer.saved"));
      navigate("/applications");
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    } finally {
      setSaving(false);
    }
  };

  const generate = () => {
    if (!result) return;
    navigate("/create", {
      state: {
        jobDescription,
        targetRole: result.analysis.jobTitle,
        company: result.analysis.company,
        analysis: result,
      },
    });
  };

  const relevantExperiences =
    result && profile
      ? result.match.relevantExperienceIds
          .map((id) => profile.experiences.find((item) => item.id === id))
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
      : [];
  const relevantProjects =
    result && profile
      ? result.match.relevantProjectIds
          .map((id) => profile.projects.find((item) => item.id === id))
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
      : [];

  return (
    <div className="page">
      <PageHeader
        eyebrow={t("nav.analyzer")}
        title={t("analyzer.title")}
        description={t("analyzer.subtitle")}
        actions={
          <span data-testid="analyzer-mode-badge">
            <Badge tone={mode === "ai" ? "accent" : "neutral"}>
              {mode === "ai" ? t("analyzer.modeAI") : t("analyzer.modeLocal")}
            </Badge>
          </span>
        }
      />

      {!profile ? (
        <EmptyState
          title={t("analyzer.noProfile")}
          action={
            <Button variant="primary" onClick={() => navigate("/profile")}>
              {t("nav.profile")}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
          <section className="card flex flex-col p-5">
            <div className="mb-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="eyebrow">{t("analyzer.mode")}</p>
                <span className="text-[10px] text-[var(--color-muted)]" data-testid="analyzer-route">
                  {mode === "ai" && route
                    ? `${route.provider.name} · ${route.model}`
                    : t("analyzer.modeLocalHintShort")}
                </span>
              </div>
              <Segmented
                value={mode}
                onChange={setMode}
                options={[
                  {
                    value: "ai",
                    label: (
                      <span className="inline-flex items-center gap-1.5">
                        <Cloud size={12} /> {t("analyzer.modeAI")}
                      </span>
                    ),
                    title: t("analyzer.modeAIHint"),
                  },
                  {
                    value: "local",
                    label: (
                      <span className="inline-flex items-center gap-1.5">
                        <Cpu size={12} /> {t("analyzer.modeLocal")}
                      </span>
                    ),
                    title: t("analyzer.modeLocalHint"),
                  },
                ]}
                className="w-full"
              />
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-[var(--color-muted)]">
                {mode === "ai" ? t("analyzer.modeAIHint") : t("analyzer.modeLocalHint")}
              </p>
              {mode === "ai" && !aiStatus.loading && (!aiStatus.configured || !aiStatus.consent) ? (
                <div className="mt-2 rounded-lg border border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)]/40 px-3 py-2 text-[10.5px] leading-relaxed text-[var(--color-warning)]">
                  <p>{!aiStatus.configured ? t("analyzer.aiNotConfigured") : t("analyzer.consentRequired")}</p>
                  <button
                    type="button"
                    className="mt-1 font-medium underline underline-offset-2"
                    onClick={() => navigate("/settings/ai")}
                  >
                    {t("analyzer.openAISettings")}
                  </button>
                </div>
              ) : null}
            </div>
            <p className="eyebrow mb-2">{t("analyzer.jobDescription")}</p>
            <Textarea
              value={jobDescription}
              onChange={(event) => setJobDescription(event.target.value)}
              placeholder={t("analyzer.pastePlaceholder")}
              className="min-h-[300px] flex-1"
            />
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-[10.5px] tabular-nums text-[var(--color-muted)]">
                {jobDescription.trim()
                  ? t("cover.wordCount", { count: jobDescription.trim().split(/\s+/).length })
                  : ""}
              </span>
              <Button
                variant="primary"
                icon={analyzing ? <Loader2 size={14} className="animate-spin" /> : <ScanSearch size={14} />}
                loading={analyzing}
                onClick={() => void run()}
                disabled={jobDescription.trim().length < 20}
              >
                {analyzing ? t("analyzer.analyzing") : t("analyzer.analyze")}
              </Button>
            </div>
            <p className="mt-3 text-[10.5px] leading-relaxed text-[var(--color-muted)]">{t("analyzer.scoreNote")}</p>
            {mode === "ai" && route ? (
              <p className="mt-3 rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] px-3 py-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
                {t("analyzer.willUse", { provider: route.provider.name, model: route.model })}
              </p>
            ) : mode === "local" ? (
              <p className="mt-3 rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] px-3 py-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
                {t("analyzer.localEngine")}
              </p>
            ) : null}
          </section>

          <div className="space-y-4">
            {!result ? (
              <div className="card flex min-h-[300px] items-center justify-center p-6">
                <EmptyState
                  icon={<Target size={18} />}
                  title={t("analyzer.noAnalysis")}
                  description={t("analyzer.subtitle")}
                  compact
                />
              </div>
            ) : (
              <>
                <section className="card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <ScoreRing score={result.match.score} label={t("analyzer.matchScore")} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-[16px] font-semibold text-[var(--color-ink)]">
                            {result.analysis.jobTitle || t("analyzer.jobTitle")}
                          </h2>
                          <Badge tone={result.engine === "ai" ? "accent" : "neutral"}>
                            {result.engine === "ai" ? t("analyzer.aiEngine") : t("analyzer.localEngine")}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-[12px] text-[var(--color-muted)]">
                          {[result.analysis.company, result.analysis.location, result.analysis.seniority]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        {result.engine === "ai" && result.provenance ? (
                          <p className="mt-1 text-[10.5px] text-[var(--color-muted)]" data-testid="analysis-provenance">
                            {result.provenance.providerName} · {result.provenance.model} ·{" "}
                            {t("analyzer.requestCount", { count: result.provenance.requests })}
                            {result.provenance.fallbackUsed ? ` · ${t("analyzer.fallbackUsed")}` : ""}
                            {result.provenance.matchSource === "deterministic"
                              ? ` · ${t("analyzer.matchDeterministic")}`
                              : ""}
                          </p>
                        ) : (
                          <p className="mt-1 text-[10.5px] text-[var(--color-muted)]" data-testid="analysis-provenance">
                            {t("analyzer.localProvenance")}
                          </p>
                        )}
                        {result.match.summary ? (
                          <p className="mt-2 max-w-xl text-[12px] leading-relaxed text-[var(--color-ink-soft)]">
                            {result.match.summary}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" icon={<BriefcaseBusiness size={13} />} loading={saving} onClick={() => void track()}>
                        {t("analyzer.save")}
                      </Button>
                      <Button size="sm" variant="primary" icon={<Sparkles size={13} />} onClick={generate}>
                        {t("analyzer.createResume")}
                      </Button>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    {[
                      { label: t("analyzer.seniority"), value: result.analysis.seniority || "—" },
                      {
                        label: t("analyzer.requiredYears"),
                        value: result.analysis.requiredYears ? `${result.analysis.requiredYears}+` : "—",
                      },
                      { label: t("analyzer.languageReq"), value: result.analysis.languageRequirements.join(", ") || "—" },
                    ].map((item) => (
                      <div key={item.label} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] px-3 py-2">
                        <p className="text-[9.5px] uppercase tracking-[0.1em] text-[var(--color-muted)]">{item.label}</p>
                        <p className="mt-0.5 truncate text-[12px] font-medium text-[var(--color-ink)]">{item.value}</p>
                      </div>
                    ))}
                  </div>

                  {result.analysis.summary ? (
                    <div className="mt-4 rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-3">
                      <p className="eyebrow mb-1">{t("analyzer.summary")}</p>
                      <p className="text-[12px] leading-relaxed text-[var(--color-ink-soft)]">{result.analysis.summary}</p>
                    </div>
                  ) : null}
                </section>

                <div className="grid gap-4 md:grid-cols-2">
                  <section className="card p-5">
                    <h3 className="mb-2 text-[13px] font-semibold text-[var(--color-ink)]">{t("analyzer.strongMatches")}</h3>
                    {result.match.strengths.length ? (
                      <ul className="space-y-2">
                        {result.match.strengths.map((item) => (
                          <li key={item.label} className="flex items-start gap-2 text-[11.5px]">
                            <CheckCircle2
                              size={13}
                              className={cn(
                                "mt-0.5 shrink-0",
                                item.strength === "strong" ? "text-[var(--color-success)]" : "text-[var(--color-warning)]",
                              )}
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-medium text-[var(--color-ink)]">{item.label}</p>
                                <Badge tone={item.strength === "strong" ? "success" : "warning"}>
                                  {item.strength === "strong" ? t("ai.matchConfirmed") : t("ai.matchPartial")}
                                </Badge>
                              </div>
                              {item.detail ? <p className="text-[10.5px] text-[var(--color-muted)]">{item.detail}</p> : null}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11.5px] text-[var(--color-muted)]">{t("common.noResults")}</p>
                    )}
                  </section>

                  <section className="card p-5">
                    <h3 className="mb-2 text-[13px] font-semibold text-[var(--color-ink)]">{t("analyzer.missing")}</h3>
                    {result.match.missing.length ? (
                      <ul className="space-y-2">
                        {result.match.missing.map((item) => (
                          <li key={item.label} className="flex items-start gap-2 text-[11.5px]">
                            <XCircle size={13} className="mt-0.5 shrink-0 text-[var(--color-danger)]" />
                            <div>
                              <p className="font-medium text-[var(--color-ink)]">{item.label}</p>
                              <p className="text-[10.5px] text-[var(--color-muted)]">{item.detail}</p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11.5px] text-[var(--color-muted)]">{t("validation.ok")}</p>
                    )}
                  </section>
                </div>

                {result.match.unverified.length ? (
                  <section className="card border-[var(--color-warning)]/30 p-5">
                    <div className="mb-2 flex items-center gap-2">
                      <AlertTriangle size={14} className="text-[var(--color-warning)]" />
                      <h3 className="text-[13px] font-semibold text-[var(--color-ink)]">{t("analyzer.unverified")}</h3>
                      <Badge tone="warning">{result.match.unverified.length}</Badge>
                    </div>
                    <p className="mb-2 text-[10.5px] leading-relaxed text-[var(--color-muted)]">
                      {t("analyzer.unverifiedHint")}
                    </p>
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {result.match.unverified.map((item) => (
                        <li key={item.label} className="rounded-lg bg-[var(--color-raised)] px-3 py-2">
                          <p className="text-[11.5px] font-medium text-[var(--color-ink)]">{item.label}</p>
                          <p className="text-[10.5px] text-[var(--color-muted)]">{item.detail}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                <div className="grid gap-4 md:grid-cols-2">
                  <section className="card p-5">
                    <h3 className="mb-2 text-[13px] font-semibold text-[var(--color-ink)]">{t("analyzer.requiredSkills")}</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {result.analysis.requiredSkills.map((skill) => {
                        const matched = result.match.strengths.some(
                          (item) => item.label.toLowerCase() === skill.toLowerCase(),
                        );
                        const unverified = result.match.unverified.some(
                          (item) => item.label.toLowerCase() === skill.toLowerCase(),
                        );
                        return (
                          <span
                            key={skill}
                            className={cn(
                              "badge",
                              matched
                                ? "bg-[var(--color-success-soft)] text-[var(--color-success)]"
                                : unverified
                                  ? "bg-[var(--color-warning-soft)] text-[var(--color-warning)]"
                                  : "bg-[var(--color-danger-soft)] text-[var(--color-danger)]",
                            )}
                          >
                            {skill}
                          </span>
                        );
                      })}
                      {!result.analysis.requiredSkills.length ? (
                        <p className="text-[11.5px] text-[var(--color-muted)]">{t("common.noResults")}</p>
                      ) : null}
                    </div>
                    {result.analysis.preferredSkills.length ? (
                      <>
                        <p className="eyebrow mb-1.5 mt-4">{t("analyzer.preferredSkills")}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {result.analysis.preferredSkills.map((skill) => (
                            <Badge key={skill} tone="outline">
                              {skill}
                            </Badge>
                          ))}
                        </div>
                      </>
                    ) : null}
                    {result.analysis.keywords.length ? (
                      <>
                        <p className="eyebrow mb-1.5 mt-4">{t("analyzer.keywords")}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {result.analysis.keywords.map((keyword) => (
                            <Badge key={keyword} tone="neutral">
                              {keyword}
                            </Badge>
                          ))}
                        </div>
                      </>
                    ) : null}
                  </section>

                  <section className="card p-5">
                    <h3 className="mb-2 text-[13px] font-semibold text-[var(--color-ink)]">{t("analyzer.recommendations")}</h3>
                    {result.match.recommendations.length ? (
                      <ul className="space-y-1.5">
                        {result.match.recommendations.map((item) => (
                          <li key={item} className="flex items-start gap-2 text-[11.5px] text-[var(--color-ink-soft)]">
                            <ArrowRight size={12} className="mt-0.5 shrink-0 text-[var(--color-accent)] rtl:rotate-180" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11.5px] text-[var(--color-muted)]">{t("common.noResults")}</p>
                    )}
                    {result.match.weaknesses.length ? (
                      <>
                        <p className="eyebrow mb-1.5 mt-4">{t("analyzer.weaknesses")}</p>
                        <ul className="space-y-1.5">
                          {result.match.weaknesses.map((item) => (
                            <li key={item} className="flex items-start gap-2 text-[11.5px] text-[var(--color-warning)]">
                              <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                              {item}
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                  </section>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <section className="card p-5">
                    <h3 className="mb-2 text-[13px] font-semibold text-[var(--color-ink)]">{t("analyzer.relevantExperience")}</h3>
                    {relevantExperiences.length ? (
                      <div className="space-y-2">
                        {relevantExperiences.map((item) => (
                          <div key={item.id} className="rounded-lg bg-[var(--color-raised)] px-3 py-2">
                            <p className="text-[12px] font-medium text-[var(--color-ink)]">{item.jobTitle || item.company}</p>
                            <p className="text-[10.5px] text-[var(--color-muted)]">
                              {[item.company, item.startDate, item.isCurrent ? t("common.present") : item.endDate]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11.5px] text-[var(--color-muted)]">{t("common.noResults")}</p>
                    )}
                  </section>
                  <section className="card p-5">
                    <h3 className="mb-2 text-[13px] font-semibold text-[var(--color-ink)]">{t("analyzer.relevantProjects")}</h3>
                    {relevantProjects.length ? (
                      <div className="space-y-2">
                        {relevantProjects.map((item) => (
                          <div key={item.id} className="rounded-lg bg-[var(--color-raised)] px-3 py-2">
                            <p className="text-[12px] font-medium text-[var(--color-ink)]">{item.name}</p>
                            <p className="line-clamp-2 text-[10.5px] text-[var(--color-muted)]">{item.description}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11.5px] text-[var(--color-muted)]">{t("common.noResults")}</p>
                    )}
                  </section>
                </div>

                <section className="card p-5">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-[13px] font-semibold text-[var(--color-ink)]">{t("analyzer.responsibilities")}</h3>
                    <span className="text-[10.5px] text-[var(--color-muted)]">{result.analysis.responsibilities.length}</span>
                  </div>
                  <ul className="space-y-1.5">
                    {result.analysis.responsibilities.map((item, index) => (
                      <li key={index} className="flex items-start gap-2 text-[11.5px] text-[var(--color-ink-soft)]">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--color-accent)]" />
                        {item}
                      </li>
                    ))}
                  </ul>
                  {result.analysis.education.length ? (
                    <div className="mt-3 border-t border-[var(--color-line)] pt-2">
                      <p className="eyebrow mb-1">{t("analyzer.education")}</p>
                      <p className="text-[11.5px] text-[var(--color-ink-soft)]">{result.analysis.education.join(" · ")}</p>
                    </div>
                  ) : null}
                </section>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
