import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Server,
  ShieldCheck,
  Star,
  Trash2,
  Wifi,
} from "lucide-react";
import type { AIProvider, AISettings, AITask, OpenAICompatiblePreset, ProviderKind } from "@/types/ai";
import { AI_TASKS, FREE_PRESETS, LOCAL_PRESETS, PROVIDER_PRESETS } from "@/types/ai";
import { isLocalEndpoint, providerCapabilities } from "@/lib/ai/http";
import { PROVIDER_DIAGNOSTICS_KEY } from "@/lib/ai/diagnostics";
import type { ResumeLanguage } from "@/types/resume";
import { useT } from "@/lib/i18n";
import { useAsyncData } from "@/lib/hooks";
import { aiProviderRepository } from "@/lib/db/repositories/aiProviders";
import { defaultAISettings, settingsRepository } from "@/lib/db/repositories/settings";
import { testProvider } from "@/lib/ai/client";
import { secretsArePersistent } from "@/lib/security/secrets";
import { useAIStatusStore } from "@/lib/bootstrap";
import { toast } from "@/lib/store/toasts";
import { PageHeader, Badge } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, Input, Select } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/utils";

interface ProviderDraft {
  id?: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
  apiKey: string;
  isDefault: boolean;
  hasKey?: boolean;
}

interface ProviderDiagnostic {
  ok: boolean;
  detail: string;
  latencyMs: number;
  at: string;
}

const TASK_LABELS: Record<
  AITask,
  "ai.task.cv" | "ai.task.jobAnalysis" | "ai.task.resume" | "ai.task.coverLetter"
> = {
  "cv-extraction": "ai.task.cv",
  "job-analysis": "ai.task.jobAnalysis",
  "resume-generation": "ai.task.resume",
  "cover-letter": "ai.task.coverLetter",
};

const newProviderDraft = (kind: ProviderKind = "openai"): ProviderDraft => ({
  name: PROVIDER_PRESETS[kind].label,
  kind,
  baseUrl: PROVIDER_PRESETS[kind].baseUrl,
  model: PROVIDER_PRESETS[kind].models[0] ?? "",
  temperature: 0.4,
  maxTokens: 3000,
  apiKey: "",
  isDefault: false,
});

export function AISettingsPage() {
  const t = useT();
  const { data, loading, reload } = useAsyncData(async () => {
    const [providers, settings] = await Promise.all([aiProviderRepository.list(), settingsRepository.getAI()]);
    return { providers, settings };
  }, []);
  const refreshAI = useAIStatusStore((state) => state.refresh);

  const [draft, setDraft] = useState<ProviderDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string; latencyMs: number } | null>(null);
  const [removing, setRemoving] = useState<AIProvider | null>(null);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<AISettings>(defaultAISettings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [diagnostics, setDiagnostics] = useState<Record<string, ProviderDiagnostic>>({});
  const [diagTesting, setDiagTesting] = useState<string | null>(null);

  useEffect(() => {
    if (data?.settings) setSettings(data.settings);
  }, [data?.settings]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PROVIDER_DIAGNOSTICS_KEY);
      if (raw) setDiagnostics(JSON.parse(raw) as Record<string, ProviderDiagnostic>);
    } catch {
      // Diagnostics are informational; corrupt local state is ignored.
    }
  }, []);

  const storeDiagnostic = (providerId: string, result: ProviderDiagnostic) => {
    setDiagnostics((previous) => {
      const next = { ...previous, [providerId]: result };
      try {
        localStorage.setItem(PROVIDER_DIAGNOSTICS_KEY, JSON.stringify(next));
      } catch {
        // Storage may be unavailable in locked-down browsers; keep in memory.
      }
      return next;
    });
  };

  const persistent = secretsArePersistent();
  const providers = data?.providers ?? [];
  const effectiveDefault =
    providers.find((provider) => provider.id === settings.providerId) ??
    providers.find((provider) => provider.isDefault) ??
    providers[0];
  const kindPresets = useMemo(() => PROVIDER_PRESETS, []);
  const compatiblePresets = useMemo(() => [...FREE_PRESETS, ...LOCAL_PRESETS], []);
  const draftKeyOptional = Boolean(draft && draft.kind === "openai" && isLocalEndpoint(draft.baseUrl));
  const selectedPreset = compatiblePresets.find((preset) => preset.baseUrl === draft?.baseUrl);

  const openNew = () => {
    setTestResult(null);
    setDraft(newProviderDraft());
  };

  const openEdit = (provider: AIProvider) => {
    setTestResult(null);
    setDraft({
      id: provider.id,
      name: provider.name,
      kind: provider.kind,
      baseUrl: provider.baseUrl,
      model: provider.model,
      temperature: provider.temperature,
      maxTokens: provider.maxTokens,
      apiKey: "",
      isDefault: provider.isDefault,
      hasKey: provider.hasKey,
    });
  };

  const changeKind = (kind: ProviderKind) => {
    if (!draft) return;
    const preset = kindPresets[kind];
    setDraft({
      ...draft,
      kind,
      name: draft.id ? draft.name : preset.label,
      baseUrl: preset.baseUrl,
      model: preset.models[0] ?? draft.model,
    });
    setTestResult(null);
  };

  const applyOpenAIPreset = (preset: OpenAICompatiblePreset) => {
    if (!draft) return;
    setDraft({
      ...draft,
      kind: "openai",
      name: preset.label,
      baseUrl: preset.baseUrl,
      model: preset.model,
    });
    setTestResult(null);
  };

  const runTest = async () => {
    if (!draft) return;
    setTesting(true);
    setTestResult(null);
    try {
      const providerShape: AIProvider = {
        id: draft.id ?? "draft",
        name: draft.name,
        kind: draft.kind,
        baseUrl: draft.baseUrl,
        model: draft.model,
        secretRef: "draft",
        hasKey: Boolean(draft.apiKey) || Boolean(draft.hasKey),
        temperature: draft.temperature,
        maxTokens: draft.maxTokens,
        isDefault: draft.isDefault,
        createdAt: "",
        updatedAt: "",
      };
      const result = await testProvider(providerShape, draft.apiKey || undefined);
      setTestResult(result);
      toast[result.ok ? "success" : "error"](result.ok ? t("ai.testOk") : t("ai.testFailed"));
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : t("ai.testFailed");
      setTestResult({ ok: false, detail: message, latencyMs: 0 });
      toast.error(t("ai.testFailed"), message);
    } finally {
      setTesting(false);
    }
  };

  const runDiagnostic = async (provider: AIProvider) => {
    setDiagTesting(provider.id);
    try {
      const result = await testProvider(provider);
      storeDiagnostic(provider.id, { ...result, at: new Date().toISOString() });
    } catch (reason) {
      storeDiagnostic(provider.id, {
        ok: false,
        detail: reason instanceof Error ? reason.message : t("ai.testFailed"),
        latencyMs: 0,
        at: new Date().toISOString(),
      });
    } finally {
      setDiagTesting(null);
    }
  };

  const saveProvider = async () => {
    if (!draft) return;
    if (!draft.name.trim() || !draft.baseUrl.trim() || !draft.model.trim()) {
      toast.error(t("ai.requiredFields"));
      return;
    }
    setSaving(true);
    try {
      if (draft.id) {
        await aiProviderRepository.update(draft.id, {
          name: draft.name,
          kind: draft.kind,
          baseUrl: draft.baseUrl,
          model: draft.model,
          temperature: draft.temperature,
          maxTokens: draft.maxTokens,
          apiKey: draft.apiKey || undefined,
          isDefault: draft.isDefault,
        });
      } else {
        await aiProviderRepository.create({
          name: draft.name,
          kind: draft.kind,
          baseUrl: draft.baseUrl,
          model: draft.model,
          temperature: draft.temperature,
          maxTokens: draft.maxTokens,
          apiKey: draft.apiKey || undefined,
          isDefault: draft.isDefault || providers.length === 0,
        });
      }
      await refreshAI();
      toast.success(t("ai.saved"));
      setDraft(null);
      setTestResult(null);
      reload();
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    } finally {
      setSaving(false);
    }
  };

  const makeDefault = async (provider: AIProvider) => {
    try {
      await aiProviderRepository.setDefault(provider.id);
      const next: AISettings = { ...settings, providerId: provider.id };
      await settingsRepository.saveAI(next);
      setSettings(next);
      await refreshAI();
      toast.success(t("common.saved"));
      reload();
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      await aiProviderRepository.remove(removing.id);
      // Never leave a task routed to a provider that no longer exists.
      const taskProviders = { ...(settings.taskProviders ?? {}) };
      for (const task of AI_TASKS) {
        if (taskProviders[task] === removing.id) taskProviders[task] = null;
      }
      const nextSettings: AISettings = {
        ...settings,
        taskProviders,
        providerId: settings.providerId === removing.id ? null : settings.providerId,
      };
      await settingsRepository.saveAI(nextSettings);
      setSettings(nextSettings);
      await refreshAI();
      toast.success(t("ai.deleted"));
      setRemoving(null);
      reload();
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    } finally {
      setBusy(false);
    }
  };

  const setTaskProvider = (task: AITask, value: string) => {
    setSettings((current) => ({
      ...current,
      taskProviders: { ...(current.taskProviders ?? {}), [task]: value || null },
    }));
  };

  const setTaskModel = (task: AITask, value: string) => {
    setSettings((current) => ({
      ...current,
      taskModels: { ...(current.taskModels ?? {}), [task]: value },
    }));
  };

  const taskProviderFor = (task: AITask) =>
    providers.find((provider) => provider.id === (settings.taskProviders?.[task] ?? effectiveDefault?.id));

  const saveSettings = async () => {
    setSavingSettings(true);
    try {
      const next = settings.sendProfileDataConsent ? settings : { ...settings, fallbackEnabled: false };
      await settingsRepository.saveAI(next);
      setSettings(next);
      await refreshAI();
      toast.success(t("ai.saved"));
    } catch (reason) {
      toast.error(t("common.error"), reason instanceof Error ? reason.message : t("toast.genericError"));
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow={t("nav.aiSettings")}
        title={t("ai.title")}
        description={t("ai.subtitle")}
        actions={
          <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={openNew}>
            {t("ai.addProvider")}
          </Button>
        }
      />

      {!persistent ? (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)] px-3 py-2.5 text-[11.5px] leading-relaxed text-[var(--color-warning)]">
          <ShieldCheck size={14} className="mt-0.5 shrink-0" />
          {t("ai.webWarning")}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-[var(--color-ink)]">{t("ai.title")}</h2>
            <Badge tone={providers.length ? "success" : "neutral"}>
              {providers.length ? `${providers.length}` : t("ai.noProviders")}
            </Badge>
          </div>

          {loading ? (
            <div className="card flex h-32 items-center justify-center gap-2 text-[12px] text-[var(--color-muted)]">
              <Loader2 size={15} className="animate-spin" /> {t("common.loading")}
            </div>
          ) : !providers.length ? (
            <div className="card p-6 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--color-line)] bg-[var(--color-raised)] text-[var(--color-accent)]">
                <KeyRound size={19} />
              </div>
              <p className="text-[13px] font-medium text-[var(--color-ink)]">{t("ai.noProviders")}</p>
              <p className="mx-auto mt-1 max-w-md text-[11.5px] leading-relaxed text-[var(--color-muted)]">{t("ai.noProvidersBody")}</p>
              <Button className="mt-4" variant="primary" size="sm" icon={<Plus size={13} />} onClick={openNew}>
                {t("ai.addProvider")}
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {providers.map((provider) => {
                const keyOptional = provider.kind === "openai" && isLocalEndpoint(provider.baseUrl);
                return (
                  <article key={provider.id} className="card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
                          <Server size={16} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="truncate text-[13px] font-semibold text-[var(--color-ink)]">{provider.name}</h3>
                            {provider.isDefault ? (
                              <Badge tone="accent">
                                <Star size={10} /> {t("ai.default")}
                              </Badge>
                            ) : null}
                            <Badge tone="outline">{provider.kind}</Badge>
                            <Badge tone={keyOptional || provider.hasKey ? "success" : "danger"}>
                              <Lock size={10} />{" "}
                              {keyOptional
                                ? t("ai.keyNotRequired")
                                : provider.hasKey
                                  ? t("ai.apiKeyStored")
                                  : t("ai.apiKeyMissing")}
                            </Badge>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-[var(--color-muted)]" dir="ltr">
                            {provider.model} · {provider.baseUrl}
                          </p>
                          <p className="mt-1 text-[10px] text-[var(--color-muted)]">
                            {t("ai.temperature")}: {provider.temperature} · {t("ai.maxTokens")}: {provider.maxTokens}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!provider.isDefault ? (
                          <Button size="sm" variant="ghost" icon={<Star size={12} />} onClick={() => void makeDefault(provider)}>
                            {t("ai.setDefault")}
                          </Button>
                        ) : null}
                        <Button size="sm" variant="ghost" icon={<Pencil size={12} />} onClick={() => openEdit(provider)}>
                          {t("common.edit")}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-[var(--color-danger)]"
                          icon={undefined}
                          onClick={() => setRemoving(provider)}
                          aria-label={t("ai.remove")}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {providers.length ? (
            <section className="card p-4" data-testid="provider-diagnostics">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-[13px] font-semibold text-[var(--color-ink)]">{t("ai.diagnosticsTitle")}</h2>
                  <p className="mt-1 max-w-xl text-[11px] leading-relaxed text-[var(--color-muted)]">
                    {t("ai.diagnosticsBody")}
                  </p>
                </div>
              </div>
              <div className="mt-3 space-y-2">
                {providers.map((provider) => {
                  const diagnostic = diagnostics[provider.id];
                  const capabilities = providerCapabilities(provider);
                  const keyOptional = provider.kind === "openai" && isLocalEndpoint(provider.baseUrl);
                  const usedFor = AI_TASKS.filter(
                    (task) =>
                      (settings.taskProviders?.[task] ?? effectiveDefault?.id) === provider.id,
                  );
                  return (
                    <div
                      key={provider.id}
                      className="rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-3"
                      data-testid={`diagnostic-${provider.id}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-medium text-[var(--color-ink)]">{provider.name}</p>
                          <p className="truncate text-[10.5px] text-[var(--color-muted)]" dir="ltr">
                            {provider.model} · {provider.baseUrl}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={diagTesting === provider.id}
                          onClick={() => void runDiagnostic(provider)}
                        >
                          {t("ai.testConnection")}
                        </Button>
                      </div>
                      <div className="mt-2 grid gap-0.5 text-[10.5px] leading-relaxed text-[var(--color-muted)]">
                        <p>
                          <span className="text-[var(--color-ink-soft)]">{t("ai.connectionStatus")}: </span>
                          <span
                            className={cn(
                              diagnostic?.ok
                                ? "text-[var(--color-success)]"
                                : diagnostic
                                  ? "text-[var(--color-danger)]"
                                  : "text-[var(--color-muted)]",
                            )}
                          >
                            {diagnostic
                              ? diagnostic.ok
                                ? t("ai.connected")
                                : t("ai.connectionFailed")
                              : t("ai.neverTested")}
                          </span>
                          {diagnostic?.latencyMs ? ` · ${diagnostic.latencyMs} ms` : ""}
                        </p>
                        {diagnostic ? (
                          <p>
                            <span className="text-[var(--color-ink-soft)]">{t("ai.lastChecked")}: </span>
                            {new Date(diagnostic.at).toLocaleString()}
                          </p>
                        ) : null}
                        {diagnostic && !diagnostic.ok ? (
                          <p className="break-words text-[var(--color-danger)]">
                            <span>{t("ai.lastError")}: </span>
                            {diagnostic.detail.slice(0, 240)}
                          </p>
                        ) : null}
                        <p>
                          <span className="text-[var(--color-ink-soft)]">{t("ai.keyRequirement")}: </span>
                          {keyOptional
                            ? t("ai.keyNotRequired")
                            : provider.hasKey
                              ? t("ai.apiKeyStored")
                              : t("ai.apiKeyMissing")}
                        </p>
                        <p>
                          <span className="text-[var(--color-ink-soft)]">{t("ai.capabilities")}: </span>
                          {capabilities.jsonMode ? t("ai.jsonModeSupported") : t("ai.jsonModeUnavailable")} ·{" "}
                          {t("ai.outputCap")}:{" "}
                          {capabilities.maxOutputTokens ?? (provider.maxTokens || t("ai.defaultOutputCap"))}
                        </p>
                        <p>
                          <span className="text-[var(--color-ink-soft)]">{t("ai.supportsTasks")}: </span>
                          {usedFor.length ? usedFor.map((task) => t(TASK_LABELS[task])).join(", ") : "—"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {providers.length ? (
            <section className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-[13px] font-semibold text-[var(--color-ink)]">{t("ai.routingTitle")}</h2>
                  <p className="mt-1 max-w-xl text-[11px] leading-relaxed text-[var(--color-muted)]">
                    {t("ai.routingBody")}
                  </p>
                </div>
                <Badge tone="outline">{AI_TASKS.length}</Badge>
              </div>

              <div className="mt-3 space-y-2.5">
                {AI_TASKS.map((task) => {
                  const taskProvider = taskProviderFor(task);
                  return (
                    <div
                      key={task}
                      className="grid items-end gap-2 sm:grid-cols-[1fr_1.1fr_1fr]"
                    >
                      <p className="text-[11.5px] font-medium text-[var(--color-ink)] sm:pb-2">{t(TASK_LABELS[task])}</p>
                      <Select
                        aria-label={t(TASK_LABELS[task])}
                        value={settings.taskProviders?.[task] ?? ""}
                        onChange={(event) => setTaskProvider(task, event.target.value)}
                      >
                        <option value="">
                          {t("ai.useDefault", { name: effectiveDefault?.name ?? "—" })}
                        </option>
                        {providers.map((provider) => (
                          <option key={provider.id} value={provider.id}>
                            {provider.name}
                          </option>
                        ))}
                      </Select>
                      <Input
                        dir="ltr"
                        aria-label={`${t(TASK_LABELS[task])} — ${t("ai.taskModel")}`}
                        placeholder={taskProvider?.model || t("ai.taskModel")}
                        value={settings.taskModels?.[task] ?? ""}
                        onChange={(event) => setTaskModel(task, event.target.value)}
                      />
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-[var(--color-muted)]">{t("ai.taskModelHint")}</p>

              <div className="mt-3 rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-3">
                <Checkbox
                  checked={settings.fallbackEnabled}
                  disabled={!settings.sendProfileDataConsent}
                  onChange={(checked) => setSettings({ ...settings, fallbackEnabled: checked })}
                  label={t("ai.fallback")}
                  description={t("ai.fallbackHint")}
                />
                {!settings.sendProfileDataConsent ? (
                  <p className="mt-2 text-[10.5px] leading-relaxed text-[var(--color-warning)]">
                    {t("ai.fallbackNoConsent")}
                  </p>
                ) : null}
              </div>

              <div className="mt-3 flex justify-end">
                <Button
                  variant="primary"
                  loading={savingSettings}
                  data-save="task-routing"
                  onClick={() => void saveSettings()}
                >
                  {t("ai.saveRouting")}
                </Button>
              </div>
            </section>
          ) : null}

          <section className="card p-4">
            <h2 className="mb-3 text-[13px] font-semibold text-[var(--color-ink)]">{t("ai.advanced")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("ai.temperature")} hint="0–1">
                <Input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.defaultTemperature}
                  onChange={(event) => setSettings({ ...settings, defaultTemperature: Number(event.target.value) })}
                />
              </Field>
              <Field label={t("ai.maxTokens")}>
                <Input
                  type="number"
                  min={256}
                  max={32000}
                  step={128}
                  value={settings.defaultMaxTokens}
                  onChange={(event) => setSettings({ ...settings, defaultMaxTokens: Number(event.target.value) })}
                />
              </Field>
              <Field label={t("ai.timeout")} hint="ms" className="sm:col-span-2">
                <Input
                  type="number"
                  min={10000}
                  max={300000}
                  step={5000}
                  value={settings.requestTimeoutMs}
                  onChange={(event) => setSettings({ ...settings, requestTimeoutMs: Number(event.target.value) })}
                />
              </Field>
              <Field label={t("generator.documentLanguage")}>
                <Select
                  value={settings.language}
                  onChange={(event) => setSettings({ ...settings, language: event.target.value as ResumeLanguage })}
                >
                  <option value="en">{t("common.english")}</option>
                  <option value="ar">{t("common.arabic")}</option>
                </Select>
              </Field>
              <div className="flex items-end">
                <Checkbox
                  checked={settings.sendProfileDataConsent}
                  onChange={(checked) => setSettings({ ...settings, sendProfileDataConsent: checked })}
                  label={t("ai.consentToggle")}
                />
              </div>
            </div>
            <div className="mt-3 flex justify-end">
              <Button
                variant="primary"
                loading={savingSettings}
                data-save="generation-defaults"
                onClick={() => void saveSettings()}
              >
                {t("ai.saveDefaults")}
              </Button>
            </div>
          </section>
        </div>

        <aside className="space-y-3">
          <section className="card p-4">
            <div className="flex items-center gap-2">
              <ShieldCheck size={15} className="text-[var(--color-accent)]" />
              <h3 className="text-[12.5px] font-semibold text-[var(--color-ink)]">{t("ai.securityTitle")}</h3>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">{t("ai.securityBody")}</p>
          </section>
          <section className="card p-4">
            <div className="flex items-center gap-2">
              <Wifi size={15} className="text-[var(--color-accent)]" />
              <h3 className="text-[12.5px] font-semibold text-[var(--color-ink)]">{t("ai.consentTitle")}</h3>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">{t("ai.consentBody")}</p>
          </section>
          <section className="card p-4">
            <div className="flex items-center gap-2">
              <Server size={15} className="text-[var(--color-accent)]" />
              <h3 className="text-[12.5px] font-semibold text-[var(--color-ink)]">{t("ai.localTitle")}</h3>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">{t("ai.localBody")}</p>
          </section>
          <section className="card p-4">
            <div className="flex items-center gap-2">
              <KeyRound size={15} className="text-[var(--color-copper)]" />
              <h3 className="text-[12.5px] font-semibold text-[var(--color-ink)]">{t("ai.costTitle")}</h3>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">{t("ai.costBody")}</p>
          </section>
        </aside>
      </div>

      <Modal
        open={Boolean(draft)}
        onClose={() => {
          setDraft(null);
          setTestResult(null);
        }}
        title={draft?.id ? t("ai.editProvider") : t("ai.addProvider")}
        size="lg"
        footer={
          <>
            <Button
              variant="secondary"
              icon={testing ? <Loader2 size={13} className="animate-spin" /> : <Wifi size={13} />}
              loading={testing}
              onClick={() => void runTest()}
              disabled={saving}
            >
              {testing ? t("ai.testing") : t("ai.test")}
            </Button>
            <span className="flex-1" />
            <Button variant="ghost" onClick={() => setDraft(null)} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void saveProvider()}>
              {t("common.save")}
            </Button>
          </>
        }
      >
        {draft ? (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("ai.providerType")}>
                <Select value={draft.kind} onChange={(event) => changeKind(event.target.value as ProviderKind)}>
                  {(Object.keys(kindPresets) as ProviderKind[]).map((kind) => (
                    <option key={kind} value={kind}>
                      {kindPresets[kind].label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("ai.providerName")}>
                <Input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              </Field>
              <Field label={t("ai.baseUrl")} hint={kindPresets[draft.kind].docs} className="sm:col-span-2">
                <Input dir="ltr" value={draft.baseUrl} onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })} />
              </Field>
              <Field label={t("ai.model")} hint={t("ai.modelHint")}>
                <Input dir="ltr" value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })} />
              </Field>
              <Field
                label={t("ai.apiKey")}
                hint={draftKeyOptional ? t("ai.keyOptionalHint") : draft.hasKey ? t("ai.apiKeyKeep") : undefined}
              >
                <Input
                  type="password"
                  dir="ltr"
                  autoComplete="off"
                  placeholder={
                    draftKeyOptional
                      ? t("ai.keyOptionalPlaceholder")
                      : draft.hasKey
                        ? t("ai.apiKeyStored")
                        : t("ai.keyPlaceholder")
                  }
                  value={draft.apiKey}
                  onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
                />
              </Field>
              <Field label={t("ai.temperature")}>
                <Input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={draft.temperature}
                  onChange={(event) => setDraft({ ...draft, temperature: Number(event.target.value) })}
                />
              </Field>
              <Field label={t("ai.maxTokens")}>
                <Input
                  type="number"
                  min={256}
                  max={32000}
                  step={128}
                  value={draft.maxTokens}
                  onChange={(event) => setDraft({ ...draft, maxTokens: Number(event.target.value) })}
                />
              </Field>
            </div>

            <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] p-2.5">
              <Checkbox
                checked={draft.isDefault}
                onChange={(checked) => setDraft({ ...draft, isDefault: checked })}
                label={t("ai.setDefault")}
              />
            </div>

            {draft.kind === "openai" ? (
              <div>
                <p className="label">{t("ai.preset")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {compatiblePresets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      title={preset.note}
                      onClick={() => applyOpenAIPreset(preset)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                        draft.baseUrl === preset.baseUrl
                          ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                          : "border-[var(--color-line)] text-[var(--color-muted)] hover:border-[var(--color-line-strong)]",
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                {selectedPreset?.note ? (
                  <p className="mt-1.5 text-[10.5px] text-[var(--color-muted)]">{selectedPreset.note}</p>
                ) : null}
              </div>
            ) : null}

            {testResult ? (
              <div
                className={cn(
                  "flex items-start gap-2 rounded-lg px-3 py-2 text-[11.5px]",
                  testResult.ok
                    ? "bg-[var(--color-success-soft)] text-[var(--color-success)]"
                    : "bg-[var(--color-danger-soft)] text-[var(--color-danger)]",
                )}
              >
                {testResult.ok ? <CheckCircle2 size={14} className="mt-0.5" /> : <Wifi size={14} className="mt-0.5" />}
                <div>
                  <p className="font-medium">{testResult.ok ? t("ai.testOk") : t("ai.testFailed")}</p>
                  <p className="text-[10.5px] opacity-80">
                    {testResult.latencyMs ? `${testResult.latencyMs} ms · ` : ""}
                    {testResult.detail}
                  </p>
                </div>
              </div>
            ) : null}

            <p className="text-[10.5px] leading-relaxed text-[var(--color-muted)]">
              {t("ai.usageHint")} {t("ai.costBody")}
            </p>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(removing)}
        title={t("ai.remove")}
        description={t("ai.removeBody")}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        loading={busy}
        onConfirm={() => void remove()}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}
