import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import type { ValidationReport, ValidationWarning } from "@/lib/resume/validate";
import { useT, type TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const codeKeys: Record<ValidationWarning["code"], TranslationKey> = {
  metric: "validation.unsupportedMetric",
  organization: "validation.unsupportedOrg",
  degree: "validation.unsupportedDegree",
  certification: "validation.unsupportedOrg",
  skill: "validation.unsupportedSkill",
  date: "validation.unsupportedDate",
  generic: "validation.generic",
};

export function ValidationPanel({
  report,
  className,
  compact,
}: {
  report: ValidationReport | null;
  className?: string;
  compact?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!report) return null;

  if (report.ok) {
    return (
      <div
        className={cn(
          "flex items-center gap-2 rounded-lg border border-[var(--color-success)]/25 bg-[var(--color-success-soft)] px-3 py-2 text-[11.5px] text-[var(--color-success)]",
          className,
        )}
      >
        <CheckCircle2 size={14} />
        <span className="font-medium">{t("validation.ok")}</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)]",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 px-3 py-2 text-start text-[11.5px] text-[var(--color-warning)]"
        aria-expanded={open}
      >
        <AlertTriangle size={14} className="shrink-0" />
        <span className="flex-1 font-medium">
          {t("validation.warning")} · {t("validation.warningsCount", { count: report.warnings.length })}
        </span>
        {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
      </button>
      {open || !compact ? (
        <ul className="space-y-1.5 border-t border-[var(--color-warning)]/20 px-3 py-2">
          {report.warnings.slice(0, 8).map((warning) => (
            <li key={warning.id} className="text-[11px] leading-snug text-[var(--color-ink-soft)]">
              <span className="badge me-1.5 bg-[var(--color-warning)]/10 text-[var(--color-warning)]">
                {warning.code}
              </span>
              {warning.value
                ? t(codeKeys[warning.code], { value: warning.value })
                : t(codeKeys[warning.code], { value: warning.section })}
              {warning.section ? (
                <span className="text-[var(--color-muted)]"> — {warning.section}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
