import { useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  BriefcaseBusiness,
  FolderKanban,
  GraduationCap,
  Languages as LanguagesIcon,
  Plus,
  Save,
  Sparkles,
  Trash2,
  UserRound,
  Wand2,
} from "lucide-react";
import type { EducationKind, Profile, Proficiency, SkillCategory } from "@/types/profile";
import { profileCompletion } from "@/types/profile";
import { newId } from "@/lib/db/helpers";
import { useProfileStore } from "@/lib/store/profile";
import { useT } from "@/lib/i18n";
import { useUIStore } from "@/lib/store/ui";
import { toast } from "@/lib/store/toasts";
import { Badge, PageHeader, ProgressBar } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { CommaListInput, EntryCard, StringListEditor } from "./ProfileParts";
import { formatMonth } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const emptyExperience = () => ({
  id: newId("exp"),
  company: "",
  jobTitle: "",
  employmentType: "",
  location: "",
  startDate: "",
  endDate: "",
  isCurrent: false,
  responsibilities: [],
  achievements: [],
  technologies: [],
});

const emptyEducation = () => ({
  id: newId("edu"),
  institution: "",
  qualification: "",
  fieldOfStudy: "",
  kind: "degree" as EducationKind,
  location: "",
  startDate: "",
  endDate: "",
  description: "",
});

const emptyCertification = () => ({
  id: newId("cert"),
  name: "",
  issuer: "",
  issueDate: "",
  credentialUrl: "",
  description: "",
});

const emptySkill = () => ({
  id: newId("skill"),
  name: "",
  category: "technical" as SkillCategory,
  proficiency: "intermediate" as Proficiency,
  years: null as number | null,
});

const emptyProject = () => ({
  id: newId("proj"),
  name: "",
  description: "",
  role: "",
  technologies: [],
  achievements: [],
  projectUrl: "",
  repoUrl: "",
});

const emptyLanguage = () => ({
  id: newId("lang"),
  name: "",
  proficiency: "intermediate" as Proficiency,
});

export function ProfilePage() {
  const t = useT();
  const language = useUIStore((state) => state.language);
  const profile = useProfileStore((state) => state.profile);
  const profiles = useProfileStore((state) => state.profiles);
  const saveProfile = useProfileStore((state) => state.save);
  const createProfile = useProfileStore((state) => state.create);
  const removeProfile = useProfileStore((state) => state.remove);
  const setActive = useProfileStore((state) => state.setActive);

  const [draft, setDraft] = useState<Profile | null>(profile);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState("");
  const [newProfileOpen, setNewProfileOpen] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [switchTarget, setSwitchTarget] = useState<string | null>(null);
  const skipNextProfileSync = useRef(false);

  useEffect(() => {
    if (skipNextProfileSync.current) {
      skipNextProfileSync.current = false;
      return;
    }
    setDraft(profile);
  }, [profile]);

  const dirty = useMemo(() => {
    if (!draft || !profile) return false;
    return JSON.stringify(draft) !== JSON.stringify(profile);
  }, [draft, profile]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (draft) void handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  if (!draft) return null;

  const completion = profileCompletion(draft);

  const patch = (updater: (current: Profile) => Profile) => {
    setDraft((current) => (current ? updater(current) : current));
  };

  const handleSave = async () => {
    if (!draft.personal.fullName.trim()) {
      setNameError(t("profile.nameRequired"));
      return;
    }
    setNameError("");
    setSaving(true);
    try {
      skipNextProfileSync.current = true;
      const saved = await saveProfile(draft);
      setDraft(saved);
      toast.success(t("profile.saved"));
    } catch (error) {
      toast.error(t("toast.error"), error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const move = <T,>(items: T[], index: number, direction: -1 | 1): T[] => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return items;
    const next = [...items];
    const [item] = next.splice(index, 1);
    if (item) next.splice(target, 0, item);
    return next;
  };

  const switchProfile = async (id: string) => {
    if (id === draft.id) return;
    if (dirty) {
      setSwitchTarget(id);
      return;
    }
    await setActive(id);
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow={t("nav.profile")}
        title={t("profile.title")}
        description={t("profile.subtitle")}
        actions={
          <>
            {dirty ? <Badge tone="warning">{t("common.unsavedChanges")}</Badge> : null}
            <Button variant="primary" icon={<Save size={14} />} loading={saving} onClick={handleSave}>
              {t("profile.saveProfile")}
            </Button>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="space-y-3">
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="eyebrow">{t("profile.allProfiles")}</p>
              <button
                type="button"
                onClick={() => {
                  setNewProfileName("");
                  setNewProfileOpen(true);
                }}
                className="rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-raised)] hover:text-[var(--color-ink)]"
                aria-label={t("profile.addProfile")}
              >
                <Plus size={13} />
              </button>
            </div>
            <div className="space-y-1">
              {profiles.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => void switchProfile(entry.id)}
                  className={cn(
                    "w-full rounded-lg border px-2.5 py-2 text-start transition-colors",
                    entry.id === draft.id
                      ? "border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]"
                      : "border-transparent hover:bg-[var(--color-raised)]",
                  )}
                >
                  <span className="block truncate text-[12px] font-medium text-[var(--color-ink)]">
                    {entry.personal.fullName || t("common.untitled")}
                  </span>
                  <span className="block truncate text-[10.5px] text-[var(--color-muted)]">
                    {entry.personal.professionalTitle || t("common.notSet")}
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[10.5px] leading-snug text-[var(--color-muted)]">{t("profile.profileHint")}</p>
          </div>

          <div className="card p-4">
            <div className="flex items-center justify-between">
              <p className="eyebrow">{t("profile.strength")}</p>
              <span className="text-[18px] font-semibold tabular-nums text-[var(--color-ink)]">{completion}%</span>
            </div>
            <div className="mt-2">
              <ProgressBar value={completion} tone={completion >= 70 ? "accent" : "copper"} />
            </div>
            <ul className="mt-3 space-y-1.5 text-[11px] text-[var(--color-muted)]">
              <li className={cn(draft.personal.fullName && "text-[var(--color-ink-soft)]")}>· {t("profile.fullName")}</li>
              <li className={cn(draft.personal.summary.length > 40 && "text-[var(--color-ink-soft)]")}>· {t("profile.summary")}</li>
              <li className={cn(draft.experiences.length > 0 && "text-[var(--color-ink-soft)]")}>· {t("profile.experience")}</li>
              <li className={cn(draft.skills.length >= 3 && "text-[var(--color-ink-soft)]")}>· {t("profile.skills")}</li>
              <li className={cn(draft.languages.length > 0 && "text-[var(--color-ink-soft)]")}>· {t("profile.languages")}</li>
            </ul>
          </div>

          {profiles.length > 1 ? (
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]"
              icon={<Trash2 size={12} />}
              onClick={() => setDeleteOpen(true)}
            >
              {t("profile.deleteProfile")}
            </Button>
          ) : null}
        </aside>

        <div className="space-y-4">
          {/* Personal information */}
          <section className="card p-5">
            <SectionHeading icon={<UserRound size={14} />} title={t("profile.personal")} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("profile.fullName")} required error={nameError}>
                <Input
                  value={draft.personal.fullName}
                  invalid={Boolean(nameError)}
                  onChange={(event) => {
                    setNameError("");
                    patch((current) => ({ ...current, personal: { ...current.personal, fullName: event.target.value } }));
                  }}
                  placeholder="Sara Al-Hassan"
                />
              </Field>
              <Field label={t("profile.professionalTitle")}>
                <Input
                  value={draft.personal.professionalTitle}
                  onChange={(event) => patch((current) => ({ ...current, personal: { ...current.personal, professionalTitle: event.target.value } }))}
                  placeholder="Operations Manager"
                />
              </Field>
              <Field label={t("profile.email")}>
                <Input
                  type="email"
                  value={draft.personal.email}
                  onChange={(event) => patch((current) => ({ ...current, personal: { ...current.personal, email: event.target.value } }))}
                  placeholder="you@example.com"
                  dir="ltr"
                />
              </Field>
              <Field label={t("profile.phone")}>
                <Input
                  value={draft.personal.phone}
                  onChange={(event) => patch((current) => ({ ...current, personal: { ...current.personal, phone: event.target.value } }))}
                  placeholder="+1 555 010 2030"
                  dir="ltr"
                />
              </Field>
              <Field label={t("profile.location")}>
                <Input
                  value={draft.personal.location}
                  onChange={(event) => patch((current) => ({ ...current, personal: { ...current.personal, location: event.target.value } }))}
                  placeholder="Dubai, UAE"
                />
              </Field>
              <Field label={t("profile.linkedin")}>
                <Input
                  value={draft.personal.linkedin}
                  onChange={(event) => patch((current) => ({ ...current, personal: { ...current.personal, linkedin: event.target.value } }))}
                  placeholder="linkedin.com/in/…"
                  dir="ltr"
                />
              </Field>
              <Field label={t("profile.github")}>
                <Input
                  value={draft.personal.github}
                  onChange={(event) => patch((current) => ({ ...current, personal: { ...current.personal, github: event.target.value } }))}
                  placeholder="github.com/…"
                  dir="ltr"
                />
              </Field>
              <Field label={t("profile.portfolio")}>
                <Input
                  value={draft.personal.portfolio}
                  onChange={(event) => patch((current) => ({ ...current, personal: { ...current.personal, portfolio: event.target.value } }))}
                  placeholder="yourwork.com"
                  dir="ltr"
                />
              </Field>
              <Field label={t("profile.website")} className="sm:col-span-2">
                <Input
                  value={draft.personal.website}
                  onChange={(event) => patch((current) => ({ ...current, personal: { ...current.personal, website: event.target.value } }))}
                  placeholder="yourname.com"
                  dir="ltr"
                />
              </Field>
              <Field
                label={t("profile.summary")}
                hint={`${t("profile.summaryHint")} · ${draft.personal.summary.length} ${t("common.characters")}`}
                className="sm:col-span-2"
              >
                <Textarea
                  rows={4}
                  value={draft.personal.summary}
                  onChange={(event) => patch((current) => ({ ...current, personal: { ...current.personal, summary: event.target.value } }))}
                />
              </Field>
            </div>
          </section>

          {/* Experience */}
          <section className="card p-5">
            <SectionHeading
              icon={<BriefcaseBusiness size={14} />}
              title={t("profile.experience")}
              count={draft.experiences.length}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus size={12} />}
                  onClick={() => patch((current) => ({ ...current, experiences: [...current.experiences, emptyExperience()] }))}
                >
                  {t("profile.addExperience")}
                </Button>
              }
            />
            {draft.experiences.length === 0 ? (
              <p className="py-4 text-center text-[11.5px] text-[var(--color-muted)]">{t("profile.emptyExperience")}</p>
            ) : (
              <div className="space-y-2">
                {draft.experiences.map((item, index) => (
                  <EntryCard
                    key={item.id}
                    title={item.jobTitle || item.company || t("profile.experience")}
                    subtitle={[item.company, item.startDate && formatMonth(item.startDate, language), item.isCurrent ? t("common.present") : item.endDate && formatMonth(item.endDate, language)]
                      .filter(Boolean)
                      .join(" · ")}
                    defaultOpen={draft.experiences.length <= 2}
                    onRemove={() => patch((current) => ({ ...current, experiences: current.experiences.filter((entry) => entry.id !== item.id) }))}
                    onMoveUp={index > 0 ? () => patch((current) => ({ ...current, experiences: move(current.experiences, index, -1) })) : undefined}
                    onMoveDown={index < draft.experiences.length - 1 ? () => patch((current) => ({ ...current, experiences: move(current.experiences, index, 1) })) : undefined}
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label={t("profile.jobTitle")}>
                        <Input
                          value={item.jobTitle}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              experiences: current.experiences.map((entry) => (entry.id === item.id ? { ...entry, jobTitle: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.company")}>
                        <Input
                          value={item.company}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              experiences: current.experiences.map((entry) => (entry.id === item.id ? { ...entry, company: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.employmentType")}>
                        <Select
                          value={item.employmentType}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              experiences: current.experiences.map((entry) => (entry.id === item.id ? { ...entry, employmentType: event.target.value } : entry)),
                            }))
                          }
                        >
                          <option value="">—</option>
                          {(["fullTime", "partTime", "contract", "freelance", "internship", "volunteer", "temporary"] as const).map((key) => (
                            <option key={key} value={key}>
                              {t(`employment.${key}`)}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label={t("profile.location")}>
                        <Input
                          value={item.location}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              experiences: current.experiences.map((entry) => (entry.id === item.id ? { ...entry, location: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.startDate")}>
                        <Input
                          type="month"
                          value={item.startDate}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              experiences: current.experiences.map((entry) => (entry.id === item.id ? { ...entry, startDate: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.endDate")}>
                        <Input
                          type="month"
                          value={item.endDate}
                          disabled={item.isCurrent}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              experiences: current.experiences.map((entry) => (entry.id === item.id ? { ...entry, endDate: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <div className="sm:col-span-2">
                        <Checkbox
                          checked={item.isCurrent}
                          onChange={(checked) =>
                            patch((current) => ({
                              ...current,
                              experiences: current.experiences.map((entry) =>
                                entry.id === item.id ? { ...entry, isCurrent: checked, endDate: checked ? "" : entry.endDate } : entry,
                              ),
                            }))
                          }
                          label={t("profile.current")}
                        />
                      </div>
                      <Field label={t("profile.responsibilities")} className="sm:col-span-2">
                        <StringListEditor
                          values={item.responsibilities}
                          placeholder={t("profile.bulletPlaceholder")}
                          addLabel={t("common.add")}
                          onChange={(values) =>
                            patch((current) => ({
                              ...current,
                              experiences: current.experiences.map((entry) => (entry.id === item.id ? { ...entry, responsibilities: values } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.achievements")} className="sm:col-span-2">
                        <StringListEditor
                          values={item.achievements}
                          placeholder={t("profile.achievements")}
                          addLabel={t("common.add")}
                          onChange={(values) =>
                            patch((current) => ({
                              ...current,
                              experiences: current.experiences.map((entry) => (entry.id === item.id ? { ...entry, achievements: values } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.technologies")} className="sm:col-span-2">
                        <CommaListInput
                          values={item.technologies}
                          onChange={(values) =>
                            patch((current) => ({
                              ...current,
                              experiences: current.experiences.map((entry) => (entry.id === item.id ? { ...entry, technologies: values } : entry)),
                            }))
                          }
                          placeholder="Excel, SAP, Power BI"
                        />
                      </Field>
                    </div>
                  </EntryCard>
                ))}
              </div>
            )}
          </section>

          {/* Education */}
          <section className="card p-5">
            <SectionHeading
              icon={<GraduationCap size={14} />}
              title={t("profile.education")}
              count={draft.education.length}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus size={12} />}
                  onClick={() => patch((current) => ({ ...current, education: [...current.education, emptyEducation()] }))}
                >
                  {t("profile.addEducation")}
                </Button>
              }
            />
            {draft.education.length === 0 ? (
              <p className="py-4 text-center text-[11.5px] text-[var(--color-muted)]">{t("profile.emptyEducation")}</p>
            ) : (
              <div className="space-y-2">
                {draft.education.map((item, index) => (
                  <EntryCard
                    key={item.id}
                    title={item.qualification || item.institution || t("profile.education")}
                    subtitle={[item.institution, item.endDate && formatMonth(item.endDate, language)].filter(Boolean).join(" · ")}
                    defaultOpen={draft.education.length <= 2}
                    onRemove={() => patch((current) => ({ ...current, education: current.education.filter((entry) => entry.id !== item.id) }))}
                    onMoveUp={index > 0 ? () => patch((current) => ({ ...current, education: move(current.education, index, -1) })) : undefined}
                    onMoveDown={
                      index < draft.education.length - 1
                        ? () => patch((current) => ({ ...current, education: move(current.education, index, 1) }))
                        : undefined
                    }
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label={t("profile.institution")}>
                        <Input
                          value={item.institution}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              education: current.education.map((entry) => (entry.id === item.id ? { ...entry, institution: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.qualification")}>
                        <Input
                          value={item.qualification}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              education: current.education.map((entry) => (entry.id === item.id ? { ...entry, qualification: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.educationKind")}>
                        <Select
                          value={item.kind}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              education: current.education.map((entry) =>
                                entry.id === item.id ? { ...entry, kind: event.target.value as EducationKind } : entry,
                              ),
                            }))
                          }
                        >
                          {(["degree", "secondary", "vocational", "certificate", "course", "other"] as const).map((kind) => (
                            <option key={kind} value={kind}>
                              {t(`kind.${kind}`)}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label={t("profile.fieldOfStudy")}>
                        <Input
                          value={item.fieldOfStudy}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              education: current.education.map((entry) => (entry.id === item.id ? { ...entry, fieldOfStudy: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.location")}>
                        <Input
                          value={item.location}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              education: current.education.map((entry) => (entry.id === item.id ? { ...entry, location: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label={t("profile.startDate")}>
                          <Input
                            type="month"
                            value={item.startDate}
                            onChange={(event) =>
                              patch((current) => ({
                                ...current,
                                education: current.education.map((entry) => (entry.id === item.id ? { ...entry, startDate: event.target.value } : entry)),
                              }))
                            }
                          />
                        </Field>
                        <Field label={t("profile.endDate")}>
                          <Input
                            type="month"
                            value={item.endDate}
                            onChange={(event) =>
                              patch((current) => ({
                                ...current,
                                education: current.education.map((entry) => (entry.id === item.id ? { ...entry, endDate: event.target.value } : entry)),
                              }))
                            }
                          />
                        </Field>
                      </div>
                      <Field label={t("profile.description")} className="sm:col-span-2">
                        <Textarea
                          rows={2}
                          value={item.description}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              education: current.education.map((entry) => (entry.id === item.id ? { ...entry, description: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                    </div>
                  </EntryCard>
                ))}
              </div>
            )}
          </section>

          {/* Skills */}
          <section className="card p-5">
            <SectionHeading
              icon={<Sparkles size={14} />}
              title={t("profile.skills")}
              count={draft.skills.length}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus size={12} />}
                  onClick={() => patch((current) => ({ ...current, skills: [...current.skills, emptySkill()] }))}
                >
                  {t("profile.addSkill")}
                </Button>
              }
            />
            {draft.skills.length === 0 ? (
              <p className="py-4 text-center text-[11.5px] text-[var(--color-muted)]">{t("profile.emptySkills")}</p>
            ) : (
              <div className="space-y-1.5">
                <div className="hidden grid-cols-[1fr_140px_150px_70px_28px] gap-2 px-1 text-[10px] uppercase tracking-wider text-[var(--color-muted)] sm:grid">
                  <span>{t("profile.skillName")}</span>
                  <span>{t("profile.category")}</span>
                  <span>{t("profile.proficiency")}</span>
                  <span>{t("profile.years")}</span>
                  <span />
                </div>
                {draft.skills.map((skill) => (
                  <div key={skill.id} className="grid grid-cols-[1fr_28px] items-center gap-2 sm:grid-cols-[1fr_140px_150px_70px_28px]">
                    <Input
                      value={skill.name}
                      placeholder={t("profile.skillName")}
                      onChange={(event) =>
                        patch((current) => ({
                          ...current,
                          skills: current.skills.map((entry) => (entry.id === skill.id ? { ...entry, name: event.target.value } : entry)),
                        }))
                      }
                      className="col-span-1"
                    />
                    <Select
                      value={skill.category}
                      onChange={(event) =>
                        patch((current) => ({
                          ...current,
                          skills: current.skills.map((entry) =>
                            entry.id === skill.id ? { ...entry, category: event.target.value as SkillCategory } : entry,
                          ),
                        }))
                      }
                      className="hidden sm:block"
                    >
                      {(["technical", "soft", "tool", "domain"] as const).map((category) => (
                        <option key={category} value={category}>
                          {t(`category.${category}`)}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={skill.proficiency}
                      onChange={(event) =>
                        patch((current) => ({
                          ...current,
                          skills: current.skills.map((entry) =>
                            entry.id === skill.id ? { ...entry, proficiency: event.target.value as Proficiency } : entry,
                          ),
                        }))
                      }
                      className="hidden sm:block"
                    >
                      {(["beginner", "intermediate", "advanced", "expert"] as const).map((level) => (
                        <option key={level} value={level}>
                          {t(`proficiency.${level}` as TranslationKey)}
                        </option>
                      ))}
                    </Select>
                    <Input
                      type="number"
                      min={0}
                      max={60}
                      value={skill.years ?? ""}
                      placeholder="—"
                      onChange={(event) =>
                        patch((current) => ({
                          ...current,
                          skills: current.skills.map((entry) =>
                            entry.id === skill.id ? { ...entry, years: event.target.value === "" ? null : Number(event.target.value) } : entry,
                          ),
                        }))
                      }
                      className="hidden sm:block"
                    />
                    <button
                      type="button"
                      onClick={() => patch((current) => ({ ...current, skills: current.skills.filter((entry) => entry.id !== skill.id) }))}
                      className="rounded p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
                      aria-label={t("common.remove")}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Projects */}
          <section className="card p-5">
            <SectionHeading
              icon={<FolderKanban size={14} />}
              title={t("profile.projects")}
              count={draft.projects.length}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus size={12} />}
                  onClick={() => patch((current) => ({ ...current, projects: [...current.projects, emptyProject()] }))}
                >
                  {t("profile.addProject")}
                </Button>
              }
            />
            {draft.projects.length === 0 ? (
              <p className="py-4 text-center text-[11.5px] text-[var(--color-muted)]">{t("profile.emptyProjects")}</p>
            ) : (
              <div className="space-y-2">
                {draft.projects.map((item, index) => (
                  <EntryCard
                    key={item.id}
                    title={item.name || t("profile.projects")}
                    subtitle={[item.role, item.technologies.slice(0, 3).join(", ")].filter(Boolean).join(" · ")}
                    defaultOpen={draft.projects.length <= 2}
                    onRemove={() => patch((current) => ({ ...current, projects: current.projects.filter((entry) => entry.id !== item.id) }))}
                    onMoveUp={index > 0 ? () => patch((current) => ({ ...current, projects: move(current.projects, index, -1) })) : undefined}
                    onMoveDown={
                      index < draft.projects.length - 1
                        ? () => patch((current) => ({ ...current, projects: move(current.projects, index, 1) }))
                        : undefined
                    }
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label={t("profile.projectName")}>
                        <Input
                          value={item.name}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              projects: current.projects.map((entry) => (entry.id === item.id ? { ...entry, name: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.role")}>
                        <Input
                          value={item.role}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              projects: current.projects.map((entry) => (entry.id === item.id ? { ...entry, role: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.projectUrl")}>
                        <Input
                          value={item.projectUrl}
                          dir="ltr"
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              projects: current.projects.map((entry) => (entry.id === item.id ? { ...entry, projectUrl: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.repoUrl")}>
                        <Input
                          value={item.repoUrl}
                          dir="ltr"
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              projects: current.projects.map((entry) => (entry.id === item.id ? { ...entry, repoUrl: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.description")} className="sm:col-span-2">
                        <Textarea
                          rows={2}
                          value={item.description}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              projects: current.projects.map((entry) => (entry.id === item.id ? { ...entry, description: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.technologies")} className="sm:col-span-2">
                        <CommaListInput
                          values={item.technologies}
                          onChange={(values) =>
                            patch((current) => ({
                              ...current,
                              projects: current.projects.map((entry) => (entry.id === item.id ? { ...entry, technologies: values } : entry)),
                            }))
                          }
                          placeholder="Figma, React, PostgreSQL"
                        />
                      </Field>
                      <Field label={t("profile.achievements")} className="sm:col-span-2">
                        <StringListEditor
                          values={item.achievements}
                          addLabel={t("common.add")}
                          onChange={(values) =>
                            patch((current) => ({
                              ...current,
                              projects: current.projects.map((entry) => (entry.id === item.id ? { ...entry, achievements: values } : entry)),
                            }))
                          }
                        />
                      </Field>
                    </div>
                  </EntryCard>
                ))}
              </div>
            )}
          </section>

          {/* Certifications */}
          <section className="card p-5">
            <SectionHeading
              icon={<BadgeCheck size={14} />}
              title={t("profile.certifications")}
              count={draft.certifications.length}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus size={12} />}
                  onClick={() => patch((current) => ({ ...current, certifications: [...current.certifications, emptyCertification()] }))}
                >
                  {t("profile.addCertification")}
                </Button>
              }
            />
            {draft.certifications.length === 0 ? (
              <p className="py-4 text-center text-[11.5px] text-[var(--color-muted)]">{t("profile.emptyCertifications")}</p>
            ) : (
              <div className="space-y-2">
                {draft.certifications.map((item, index) => (
                  <EntryCard
                    key={item.id}
                    title={item.name || t("profile.certifications")}
                    subtitle={[item.issuer, item.issueDate && formatMonth(item.issueDate, language)].filter(Boolean).join(" · ")}
                    onRemove={() =>
                      patch((current) => ({ ...current, certifications: current.certifications.filter((entry) => entry.id !== item.id) }))
                    }
                    onMoveUp={index > 0 ? () => patch((current) => ({ ...current, certifications: move(current.certifications, index, -1) })) : undefined}
                    onMoveDown={
                      index < draft.certifications.length - 1
                        ? () => patch((current) => ({ ...current, certifications: move(current.certifications, index, 1) }))
                        : undefined
                    }
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label={t("profile.qualification")}>
                        <Input
                          value={item.name}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              certifications: current.certifications.map((entry) => (entry.id === item.id ? { ...entry, name: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.issuer")}>
                        <Input
                          value={item.issuer}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              certifications: current.certifications.map((entry) => (entry.id === item.id ? { ...entry, issuer: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.issueDate")}>
                        <Input
                          type="month"
                          value={item.issueDate}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              certifications: current.certifications.map((entry) => (entry.id === item.id ? { ...entry, issueDate: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.credentialUrl")}>
                        <Input
                          value={item.credentialUrl}
                          dir="ltr"
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              certifications: current.certifications.map((entry) => (entry.id === item.id ? { ...entry, credentialUrl: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                      <Field label={t("profile.description")} className="sm:col-span-2">
                        <Textarea
                          rows={2}
                          value={item.description}
                          onChange={(event) =>
                            patch((current) => ({
                              ...current,
                              certifications: current.certifications.map((entry) => (entry.id === item.id ? { ...entry, description: event.target.value } : entry)),
                            }))
                          }
                        />
                      </Field>
                    </div>
                  </EntryCard>
                ))}
              </div>
            )}
          </section>

          {/* Languages */}
          <section className="card p-5">
            <SectionHeading
              icon={<LanguagesIcon size={14} />}
              title={t("profile.languages")}
              count={draft.languages.length}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus size={12} />}
                  onClick={() => patch((current) => ({ ...current, languages: [...current.languages, emptyLanguage()] }))}
                >
                  {t("profile.addLanguage")}
                </Button>
              }
            />
            {draft.languages.length === 0 ? (
              <p className="py-4 text-center text-[11.5px] text-[var(--color-muted)]">{t("profile.emptyLanguages")}</p>
            ) : (
              <div className="space-y-1.5">
                {draft.languages.map((item) => (
                  <div key={item.id} className="grid grid-cols-[1fr_150px_28px] items-center gap-2">
                    <Input
                      value={item.name}
                      placeholder={t("profile.languageName")}
                      onChange={(event) =>
                        patch((current) => ({
                          ...current,
                          languages: current.languages.map((entry) => (entry.id === item.id ? { ...entry, name: event.target.value } : entry)),
                        }))
                      }
                    />
                    <Select
                      value={item.proficiency}
                      onChange={(event) =>
                        patch((current) => ({
                          ...current,
                          languages: current.languages.map((entry) =>
                            entry.id === item.id ? { ...entry, proficiency: event.target.value as Proficiency } : entry,
                          ),
                        }))
                      }
                    >
                      {(["beginner", "intermediate", "advanced", "expert", "native"] as const).map((level) => (
                        <option key={level} value={level}>
                          {t(`proficiency.${level}` as TranslationKey)}
                        </option>
                      ))}
                    </Select>
                    <button
                      type="button"
                      onClick={() => patch((current) => ({ ...current, languages: current.languages.filter((entry) => entry.id !== item.id) }))}
                      className="rounded p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
                      aria-label={t("common.remove")}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="flex items-center justify-between rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
            <div className="flex items-center gap-2 text-[11.5px] text-[var(--color-muted)]">
              <Wand2 size={13} />
              {dirty ? t("common.unsavedChanges") : t("common.saved")}
            </div>
            <Button variant="primary" icon={<Save size={14} />} loading={saving} onClick={handleSave}>
              {t("profile.saveProfile")}
            </Button>
          </div>
        </div>
      </div>

      <Modal
        open={newProfileOpen}
        onClose={() => setNewProfileOpen(false)}
        title={t("profile.addProfile")}
        description={t("profile.profileHint")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewProfileOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              disabled={!newProfileName.trim()}
              onClick={async () => {
                await createProfile(newProfileName.trim());
                setNewProfileOpen(false);
                toast.success(t("toast.saved"));
              }}
            >
              {t("common.create")}
            </Button>
          </>
        }
      >
        <Field label={t("profile.fullName")}>
          <Input value={newProfileName} onChange={(event) => setNewProfileName(event.target.value)} autoFocus />
        </Field>
      </Modal>

      <ConfirmDialog
        open={Boolean(switchTarget)}
        title={t("common.unsavedChanges")}
        description={t("common.discard")}
        confirmLabel={t("common.discard")}
        cancelLabel={t("common.keepEditing")}
        tone="danger"
        onClose={() => setSwitchTarget(null)}
        onConfirm={async () => {
          if (switchTarget) await setActive(switchTarget);
          setSwitchTarget(null);
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        title={t("profile.deleteProfile")}
        description={t("profile.deleteProfileBody")}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        onClose={() => setDeleteOpen(false)}
        onConfirm={async () => {
          const id = draft.id;
          await removeProfile(id);
          setDeleteOpen(false);
          toast.success(t("common.done"));
        }}
      />
    </div>
  );
}

function SectionHeading({
  icon,
  title,
  count,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  count?: number;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <span className="text-[var(--color-accent)]">{icon}</span>
        <h2 className="text-[13px] font-semibold text-[var(--color-ink)]">{title}</h2>
        {typeof count === "number" ? (
          <span className="rounded-full bg-[var(--color-canvas)] px-1.5 py-0.5 text-[10px] tabular-nums text-[var(--color-muted)]">
            {count}
          </span>
        ) : null}
      </div>
      {action}
    </div>
  );
}
