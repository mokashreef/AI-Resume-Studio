import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Check, Columns2, LayoutTemplate, Rows3 } from "lucide-react";
import type { Profile } from "@/types/profile";
import type { ResumeDocument, TemplateId } from "@/types/resume";
import type { TranslationKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n";
import { useUIStore } from "@/lib/store/ui";
import { useProfileStore } from "@/lib/store/profile";
import { buildResumeDocument, styleForTemplate, TEMPLATES } from "@/lib/resume/build";
import { PageHeader, Badge } from "@/components/ui/Misc";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { TemplatePreview } from "@/features/shared/TemplatePreview";
import { cn } from "@/lib/utils";

function sampleProfile(language: "en" | "ar", name: string, title: string): Profile {
  const now = new Date().toISOString();
  if (language === "ar") {
    return {
      id: "sample",
      personal: {
        fullName: name || "سارة الحربي",
        professionalTitle: title || "مديرة مشاريع تقنية",
        email: "sara@example.com",
        phone: "+966 50 000 0000",
        location: "الرياض، السعودية",
        linkedin: "linkedin.com/in/sara",
        github: "",
        portfolio: "",
        website: "",
        summary:
          "مديرة مشاريع تقنية بخبرة في قيادة فرق متعددة التخصصات وتسليم منتجات رقمية في مواعيدها. أركز على الوضوح التشغيلي والنتائج القابلة للقياس.",
      },
      experiences: [
        {
          id: "x1",
          company: "شركة أفق",
          jobTitle: "مديرة مشاريع أولى",
          employmentType: "دوام كامل",
          location: "الرياض",
          startDate: "2021-03",
          endDate: "",
          isCurrent: true,
          responsibilities: [
            "قيادة محفظة من ستة مشاريع رقمية عبر فرق الهندسة والتصميم والعمليات.",
            "إدخال مراجعات أسبوعية قللت تأخر التسليم وأوضحت أولويات أصحاب المصلحة.",
          ],
          achievements: ["رفعت الالتزام بمواعيد التسليم إلى 94% خلال عام واحد."],
          technologies: ["Jira", "Confluence", "Power BI"],
        },
        {
          id: "x2",
          company: "استوديو نواة",
          jobTitle: "منسقة مشاريع",
          employmentType: "دوام كامل",
          location: "جدة",
          startDate: "2018-01",
          endDate: "2021-02",
          isCurrent: false,
          responsibilities: ["تنسيق الجداول الزمنية والتواصل مع العملاء وإعداد تقارير التقدم."],
          achievements: [],
          technologies: ["Asana", "Notion"],
        },
      ],
      education: [
        {
          id: "e1",
          institution: "جامعة الملك سعود",
          qualification: "بكالوريوس",
          fieldOfStudy: "نظم المعلومات",
          kind: "degree",
          location: "الرياض",
          startDate: "2014-09",
          endDate: "2018-06",
          description: "",
        },
      ],
      certifications: [
        {
          id: "c1",
          name: "PMP",
          issuer: "معهد إدارة المشاريع",
          issueDate: "2022-04",
          credentialUrl: "",
          description: "",
        },
      ],
      skills: [
        { id: "s1", name: "إدارة المشاريع", category: "technical", proficiency: "expert", years: 7 },
        { id: "s2", name: "Agile", category: "technical", proficiency: "advanced", years: 5 },
        { id: "s3", name: "تحليل البيانات", category: "domain", proficiency: "advanced", years: 4 },
        { id: "s4", name: "Jira", category: "tool", proficiency: "expert", years: 6 },
        { id: "s5", name: "التواصل", category: "soft", proficiency: "advanced", years: 8 },
      ],
      projects: [
        {
          id: "p1",
          name: "منصة خدمة العملاء",
          description: "إعادة تصميم رحلة الدعم لتقليل زمن الاستجابة.",
          role: "مديرة المشروع",
          technologies: ["Figma", "Salesforce"],
          achievements: ["خفض زمن الاستجابة بنسبة 32%."],
          projectUrl: "",
          repoUrl: "",
        },
      ],
      languages: [
        { id: "l1", name: "العربية", proficiency: "native" },
        { id: "l2", name: "الإنجليزية", proficiency: "advanced" },
      ],
      createdAt: now,
      updatedAt: now,
    };
  }
  return {
    id: "sample",
    personal: {
      fullName: name || "Sara Al-Harbi",
      professionalTitle: title || "Technical Program Manager",
      email: "sara@example.com",
      phone: "+1 415 000 0000",
      location: "Riyadh, Saudi Arabia",
      linkedin: "linkedin.com/in/sara",
      github: "",
      portfolio: "",
      website: "",
      summary:
        "Technical program manager with a record of leading cross-functional teams and shipping digital products on schedule. Focused on operational clarity and measurable outcomes.",
    },
    experiences: [
      {
        id: "x1",
        company: "Ufuq Systems",
        jobTitle: "Senior Program Manager",
        employmentType: "Full-time",
        location: "Riyadh",
        startDate: "2021-03",
        endDate: "",
        isCurrent: true,
        responsibilities: [
          "Led a portfolio of six digital programs across engineering, design and operations.",
          "Introduced weekly reviews that reduced delivery drift and clarified stakeholder priorities.",
        ],
        achievements: ["Raised on-time delivery to 94% within one year."],
        technologies: ["Jira", "Confluence", "Power BI"],
      },
      {
        id: "x2",
        company: "Nawah Studio",
        jobTitle: "Project Coordinator",
        employmentType: "Full-time",
        location: "Jeddah",
        startDate: "2018-01",
        endDate: "2021-02",
        isCurrent: false,
        responsibilities: ["Coordinated schedules, client communication and progress reporting."],
        achievements: [],
        technologies: ["Asana", "Notion"],
      },
    ],
    education: [
      {
        id: "e1",
        institution: "King Saud University",
        qualification: "B.Sc.",
        fieldOfStudy: "Information Systems",
        kind: "degree",
        location: "Riyadh",
        startDate: "2014-09",
        endDate: "2018-06",
        description: "",
      },
    ],
    certifications: [
      {
        id: "c1",
        name: "PMP",
        issuer: "Project Management Institute",
        issueDate: "2022-04",
        credentialUrl: "",
        description: "",
      },
    ],
    skills: [
      { id: "s1", name: "Program management", category: "technical", proficiency: "expert", years: 7 },
      { id: "s2", name: "Agile delivery", category: "technical", proficiency: "advanced", years: 5 },
      { id: "s3", name: "Data analysis", category: "domain", proficiency: "advanced", years: 4 },
      { id: "s4", name: "Jira", category: "tool", proficiency: "expert", years: 6 },
      { id: "s5", name: "Stakeholder communication", category: "soft", proficiency: "advanced", years: 8 },
    ],
    projects: [
      {
        id: "p1",
        name: "Customer support platform",
        description: "Redesigned the support journey to reduce response time.",
        role: "Program lead",
        technologies: ["Figma", "Salesforce"],
        achievements: ["Reduced response time by 32%."],
        projectUrl: "",
        repoUrl: "",
      },
    ],
    languages: [
      { id: "l1", name: "Arabic", proficiency: "native" },
      { id: "l2", name: "English", proficiency: "advanced" },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export function TemplatesPage() {
  const t = useT();
  const navigate = useNavigate();
  const language = useUIStore((state) => state.language);
  const profile = useProfileStore((state) => state.profile);
  const [preview, setPreview] = useState<TemplateId | null>(null);

  const document: ResumeDocument = useMemo(() => {
    const base =
      profile && profile.experiences.length && profile.skills.length
        ? profile
        : sampleProfile(language, profile?.personal.fullName ?? "", profile?.personal.professionalTitle ?? "");
    return buildResumeDocument(base, {
      language,
      targetRole: base.personal.professionalTitle,
      company: "",
      jobDescription: "",
      customization: "",
      length: "one",
      source: "manual",
    });
  }, [profile, language]);

  const docFor = () => ({ ...document, meta: { ...document.meta, language, dir: language === "ar" ? ("rtl" as const) : ("ltr" as const) } });
  const styleFor = (templateId: TemplateId) => styleForTemplate(templateId);

  const name = (id: TemplateId) => t(`templates.${id}` as TranslationKey);
  const description = (id: TemplateId) => t(`templates.${id}.desc` as TranslationKey);

  return (
    <div className="page">
      <PageHeader
        eyebrow={t("nav.templates")}
        title={t("templates.title")}
        description={t("templates.subtitle")}
        actions={
          <Badge tone="outline">
            <LayoutTemplate size={11} /> {TEMPLATES.length}
          </Badge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {TEMPLATES.map((template) => (
          <article key={template.id} className="card flex flex-col overflow-hidden">
            <div className="border-b border-[var(--color-line)] bg-[var(--color-canvas)] p-4">
              <TemplatePreview document={docFor()} style={styleFor(template.id)} compact />
            </div>
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[13.5px] font-semibold text-[var(--color-ink)]">{name(template.id)}</h2>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--color-muted)]">{description(template.id)}</p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge tone={template.atsSafe ? "success" : "neutral"}>
                  {template.atsSafe ? t("templates.atsBadge") : t("templates.twoColumn")}
                </Badge>
                <Badge tone="outline">
                  {template.layout === "two-column" ? <Columns2 size={10} /> : <Rows3 size={10} />}
                  {template.layout === "two-column" ? t("templates.twoColumn") : t("templates.singleColumn")}
                </Badge>
                <Badge tone="outline">{template.defaultStyle.fontFamily ?? "sans"}</Badge>
              </div>
              <div className="mt-3 flex items-center gap-1.5 border-t border-[var(--color-line)] pt-3">
                <Button size="sm" variant="secondary" onClick={() => setPreview(template.id)}>
                  {t("templates.preview")}
                </Button>
                <span className="flex-1" />
                <Button
                  size="sm"
                  variant="primary"
                  icon={<ArrowUpRight size={12} />}
                  onClick={() => navigate(`/create?template=${template.id}`)}
                >
                  {t("templates.use")}
                </Button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <Modal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview ? name(preview) : ""}
        description={preview ? description(preview) : undefined}
        size="lg"
        footer={
          preview ? (
            <>
              <Button variant="ghost" onClick={() => setPreview(null)}>
                {t("common.close")}
              </Button>
              <Button
                variant="primary"
                icon={<Check size={13} />}
                onClick={() => navigate(`/create?template=${preview}`)}
              >
                {t("templates.use")}
              </Button>
            </>
          ) : undefined
        }
      >
        {preview ? (
          <div className={cn("rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] p-4")}>
            <div className="mx-auto max-w-[460px]">
              <TemplatePreview document={docFor()} style={styleFor(preview)} />
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
