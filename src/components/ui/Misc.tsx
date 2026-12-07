import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { useToastStore } from "@/lib/store/toasts";
import { CheckCircle2, Info, AlertTriangle } from "lucide-react";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("mb-7 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow mb-1.5">{eyebrow}</p> : null}
        <h1 className="serif-display text-[32px] leading-[1.1] text-[var(--color-ink)] sm:text-[36px]">{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-[var(--color-muted)]">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "accent" | "copper" | "danger" | "success" | "warning" | "outline";
  className?: string;
}) {
  const tones = {
    neutral: "bg-[var(--color-line)]/45 text-[var(--color-ink-soft)]",
    accent: "bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
    copper: "bg-[var(--color-copper-soft)] text-[var(--color-copper)]",
    danger: "bg-[var(--color-danger-soft)] text-[var(--color-danger)]",
    success: "bg-[var(--color-success-soft)] text-[var(--color-success)]",
    warning: "bg-[var(--color-warning-soft)] text-[var(--color-warning)]",
    outline: "border-[var(--color-line-strong)] text-[var(--color-muted)] bg-transparent",
  };
  return <span className={cn("badge", tones[tone], className)}>{children}</span>;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center", compact ? "py-8" : "py-16")}>
      {icon ? (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--color-line)] bg-[var(--color-raised)] text-[var(--color-muted)]">
          {icon}
        </div>
      ) : null}
      <p className="text-[13.5px] font-medium text-[var(--color-ink)]">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-[var(--color-muted)]">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: React.ReactNode; title?: string }>;
  className?: string;
}) {
  return (
    <div className={cn("segmented", className)} role="group">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          data-active={value === option.value}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn("inline-block animate-spin rounded-full border-2 border-[var(--color-line-strong)] border-t-[var(--color-accent)]", className)}
      style={{ width: size, height: size }}
      aria-hidden
    />
  );
}

export function ScoreRing({ score, size = 92, label }: { score: number; size?: number; label?: string }) {
  const radius = (size - 10) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const dash = (clamped / 100) * circumference;
  const color = clamped >= 75 ? "var(--color-accent)" : clamped >= 50 ? "var(--color-copper)" : "var(--color-danger)";
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--color-line)" strokeWidth={5} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
          style={{ transition: "stroke-dasharray 0.6s cubic-bezier(0.22,1,0.36,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[20px] font-semibold tabular-nums tracking-tight" style={{ color }}>
          {clamped}
          <span className="text-[10px] font-normal text-[var(--color-muted)]">/100</span>
        </span>
        {label ? <span className="text-[9px] uppercase tracking-wider text-[var(--color-muted)]">{label}</span> : null}
      </div>
    </div>
  );
}

export function ProgressBar({ value, tone }: { value: number; tone?: "accent" | "copper" | "danger" }) {
  const color = tone === "danger" ? "var(--color-danger)" : tone === "copper" ? "var(--color-copper)" : "var(--color-accent)";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-line)]/70">
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${Math.max(0, Math.min(100, value))}%`, backgroundColor: color }}
      />
    </div>
  );
}

export function Toaster() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);
  return (
    <div className="pointer-events-none fixed bottom-4 end-4 z-[60] flex w-[min(92vw,360px)] flex-col gap-2">
      {toasts.map((item) => (
        <div
          key={item.id}
          role="status"
          className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-pop)] animate-[slide_0.25s_ease-out]"
        >
          <span className="mt-0.5 shrink-0">
            {item.kind === "success" ? (
              <CheckCircle2 size={15} className="text-[var(--color-success)]" />
            ) : item.kind === "error" ? (
              <AlertTriangle size={15} className="text-[var(--color-danger)]" />
            ) : (
              <Info size={15} className="text-[var(--color-accent)]" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-medium leading-snug text-[var(--color-ink)]">{item.title}</p>
            {item.description ? (
              <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--color-muted)]">{item.description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dismiss(item.id)}
            className="shrink-0 rounded p-0.5 text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            aria-label="Dismiss"
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
