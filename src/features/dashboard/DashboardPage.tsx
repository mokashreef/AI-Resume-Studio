import { NavLink } from "react-router-dom";
import { ArrowUpRight, Files, Plus, Sparkles, UserRound } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useProfileStore } from "@/lib/store/profile";
import { useAsyncData } from "@/lib/hooks";
import { resumeRepository } from "@/lib/db/repositories/resumes";
import { applicationRepository, activityRepository } from "@/lib/db/repositories/applications";
import { profileRepository } from "@/lib/db/repositories/profiles";
import { profileCompletion } from "@/types/profile";
import { statusTone } from "@/types/application";
import { Badge, EmptyState, ProgressBar } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { formatDate, relativeTime } from "@/lib/utils";
import { useUIStore } from "@/lib/store/ui";
import type { TranslationKey } from "@/lib/i18n";

const statusKeys: Record<string, TranslationKey> = {
  interested: "status.interested",
  preparing: "status.preparing",
  applied: "status.applied",
  interview: "status.interview",
  rejected: "status.rejected",
  accepted: "status.accepted",
};

const activityIcons: Record<string, typeof Files> = {
  resume: Files,
  application: Sparkles,
  profile: UserRound,
  import: UserRound,
  "cover-letter": Files,
  analysis: Sparkles,
};

export function DashboardPage() {
  const t = useT();
  const language = useUIStore((state) => state.language);
  const profile = useProfileStore((state) => state.profile);
  const { data, loading } = useAsyncData(async () => {
    const [resumes, applications, stats, activity, profiles] = await Promise.all([
      resumeRepository.list(),
      applicationRepository.list(),
      applicationRepository.stats(),
      activityRepository.list(8),
      profileRepository.list(),
    ]);
    return { resumes, applications, stats, activity, profiles };
  }, []);

  const completion = profile ? profileCompletion(profile) : 0;
  const firstName = profile?.personal.fullName?.split(/\s+/)[0] ?? "";

  const stats = [
    { label: t("dashboard.totalResumes"), value: data?.resumes.length ?? 0, icon: Files, hint: t("dashboard.thisMonth") },
    { label: t("dashboard.profiles"), value: data?.profiles.length ?? 0, icon: UserRound, hint: t("profile.profileLabel") },
    { label: t("dashboard.applications"), value: data?.stats.total ?? 0, icon: Sparkles, hint: `${data?.stats.last30Days ?? 0} ${t("dashboard.thisMonth")}` },
    { label: t("dashboard.interviews"), value: data?.stats.byStatus.interview ?? 0, icon: UserRound, hint: `${data?.stats.interviewRate ?? 0}% ${t("dashboard.interviewRate")}` },
  ];

  const quickActions = [
    { to: "/create", title: t("dashboard.newResume"), hint: t("dashboard.newResumeHint"), icon: Plus, accent: true },
    { to: "/import", title: t("dashboard.importCv"), hint: t("dashboard.importCvHint"), icon: Files },
    { to: "/analyzer", title: t("dashboard.openAnalyzer"), hint: t("dashboard.openAnalyzerHint"), icon: Sparkles },
  ];

  return (
    <div className="page">
      <div className="mb-7 grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="surface-grid relative overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-7">
          <p className="eyebrow mb-2">{t("dashboard.hello")}</p>
          <h1 className="serif-display text-[34px] leading-[1.1] text-[var(--color-ink)] sm:text-[42px]">
            {firstName ? `${firstName}.` : t("app.name")}
          </h1>
          <p className="mt-2 max-w-lg text-[13px] leading-relaxed text-[var(--color-muted)]">
            {t("dashboard.subtitle")}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <NavLink to="/create">
              <Button variant="primary" size="sm" icon={<Plus size={13} />}>
                {t("dashboard.newResume")}
              </Button>
            </NavLink>
            <NavLink to="/profile">
              <Button variant="secondary" size="sm" icon={<UserRound size={13} />}>
                {t("dashboard.completeProfile")}
              </Button>
            </NavLink>
          </div>
          <p className="mt-5 text-[10.5px] uppercase tracking-[0.16em] text-[var(--color-muted)]/80">
            {formatDate(new Date().toISOString(), language, "medium")}
          </p>
        </div>

        <div className="card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between">
              <p className="eyebrow">{t("dashboard.profileStrength")}</p>
              <span className="text-[26px] font-semibold tabular-nums text-[var(--color-ink)]">{completion}%</span>
            </div>
            <div className="mt-3">
              <ProgressBar value={completion} tone={completion >= 70 ? "accent" : "copper"} />
            </div>
            <p className="mt-2.5 text-[11.5px] leading-relaxed text-[var(--color-muted)]">
              {t("dashboard.profileStrengthHint")}
            </p>
          </div>
          <NavLink to="/profile" className="mt-4 flex items-center justify-between text-[11.5px] font-medium text-[var(--color-accent)]">
            {t("dashboard.completeProfile")}
            <ArrowUpRight size={14} />
          </NavLink>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="stat-card">
              <div className="flex items-start justify-between">
                <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">{stat.label}</p>
                <Icon size={14} className="text-[var(--color-line-strong)]" />
              </div>
              <p className="mt-2 text-[28px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-[var(--color-ink)]">
                {loading ? "—" : stat.value}
              </p>
              <p className="mt-1.5 text-[10.5px] text-[var(--color-muted)]">{stat.hint}</p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-4">
          <section className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-[var(--color-ink)]">{t("dashboard.quickActions")}</h2>
            </div>
            <div className="space-y-2">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <NavLink
                    key={action.to}
                    to={action.to}
                    className="group flex items-center gap-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-raised)] p-3 transition-colors hover:border-[var(--color-line-strong)]"
                  >
                    <span
                      className={
                        action.accent
                          ? "flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                          : "flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-canvas)] text-[var(--color-ink-soft)]"
                      }
                    >
                      <Icon size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-medium text-[var(--color-ink)]">{action.title}</span>
                      <span className="block truncate text-[11px] text-[var(--color-muted)]">{action.hint}</span>
                    </span>
                    <ArrowUpRight size={14} className="text-[var(--color-muted)] transition-transform group-hover:-translate-y-0.5" />
                  </NavLink>
                );
              })}
            </div>
          </section>

          <section className="card p-5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-[var(--color-ink)]">{t("dashboard.recentResumes")}</h2>
              <NavLink to="/resumes" className="text-[11px] text-[var(--color-accent)]">
                {t("common.viewAll")}
              </NavLink>
            </div>
            {!data?.resumes.length ? (
              <EmptyState
                compact
                title={t("dashboard.noResumes")}
                action={
                  <Button size="sm" variant="secondary" onClick={() => (window.location.hash = "#/create")}>
                    {t("dashboard.newResume")}
                  </Button>
                }
              />
            ) : (
              <div>
                {data.resumes.slice(0, 4).map((resume) => (
                  <NavLink key={resume.id} to={`/resumes/${resume.id}`} className="data-row group justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium text-[var(--color-ink)]">{resume.title}</p>
                      <p className="truncate text-[11px] text-[var(--color-muted)]">
                        {[resume.company, resume.targetRole].filter(Boolean).join(" · ") || t("common.untitled")}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10.5px] text-[var(--color-muted)]">
                      {relativeTime(resume.updatedAt, language)}
                    </span>
                  </NavLink>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-[var(--color-ink)]">{t("dashboard.recentApplications")}</h2>
              <NavLink to="/applications" className="text-[11px] text-[var(--color-accent)]">
                {t("common.viewAll")}
              </NavLink>
            </div>
            {!data?.applications.length ? (
              <EmptyState compact title={t("dashboard.noApplications")} />
            ) : (
              <div>
                {data.applications.slice(0, 4).map((application) => (
                  <div key={application.id} className="data-row justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium text-[var(--color-ink)]">{application.position}</p>
                      <p className="truncate text-[11px] text-[var(--color-muted)]">{application.company}</p>
                    </div>
                    <span className={`badge ${statusTone[application.status]}`}>{t(statusKeys[application.status] ?? "common.status")}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card p-5">
            <h2 className="mb-3 text-[13px] font-semibold text-[var(--color-ink)]">{t("dashboard.funnel")}</h2>
            {!data?.stats.total ? (
              <p className="py-4 text-center text-[11.5px] text-[var(--color-muted)]">{t("dashboard.noApplications")}</p>
            ) : (
              <div className="space-y-2.5">
                {Object.entries(data.stats.byStatus).map(([status, count]) => (
                  <div key={status} className="flex items-center gap-2.5">
                    <span className="w-[58px] shrink-0 text-[10.5px] text-[var(--color-muted)]">
                      {t(statusKeys[status] ?? "common.status")}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--color-line)]/60">
                      <div
                        className="h-full rounded-full bg-[var(--color-accent)]/70"
                        style={{ width: `${Math.max(2, (count / data.stats.total) * 100)}%` }}
                      />
                    </div>
                    <span className="w-4 text-end text-[10.5px] tabular-nums text-[var(--color-ink-soft)]">{count}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 flex items-center justify-between border-t border-[var(--color-line)] pt-2.5">
              <span className="text-[10.5px] text-[var(--color-muted)]">{t("dashboard.interviewRate")}</span>
              <span className="text-[12px] font-semibold text-[var(--color-accent)]">{data?.stats.interviewRate ?? 0}%</span>
            </div>
          </section>

          <section className="card p-5">
            <h2 className="mb-2 text-[13px] font-semibold text-[var(--color-ink)]">{t("dashboard.activity")}</h2>
            {!data?.activity.length ? (
              <p className="py-3 text-[11.5px] text-[var(--color-muted)]">{t("dashboard.noActivity")}</p>
            ) : (
              <div className="space-y-2.5">
                {data.activity.slice(0, 5).map((entry) => {
                  const Icon = activityIcons[entry.type] ?? Files;
                  return (
                    <div key={entry.id} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--color-canvas)] text-[var(--color-ink-soft)]">
                        <Icon size={12} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11.5px] font-medium text-[var(--color-ink)]">{entry.title}</p>
                        <p className="truncate text-[10.5px] text-[var(--color-muted)]">
                          {entry.detail} · {relativeTime(entry.createdAt, language)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {completion < 35 ? (
        <section className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-[var(--color-line-strong)] bg-[var(--color-surface)] p-5">
          <div>
            <p className="text-[13px] font-medium text-[var(--color-ink)]">{t("dashboard.focusTitle")}</p>
            <p className="mt-1 max-w-xl text-[11.5px] leading-relaxed text-[var(--color-muted)]">{t("dashboard.focusBody")}</p>
          </div>
          <NavLink to="/profile">
            <Button size="sm" variant="secondary" icon={<ArrowUpRight size={13} />}>
              {t("dashboard.focusCta")}
            </Button>
          </NavLink>
        </section>
      ) : null}

      <p className="mt-5 text-[10px] leading-relaxed text-[var(--color-muted)]/80">
        <Badge tone="outline" className="me-1.5">{t("settings.offline")}</Badge>
      </p>
    </div>
  );
}
