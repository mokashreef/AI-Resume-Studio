import { cn } from "@/lib/utils";

export function Field({
  label,
  hint,
  error,
  required,
  htmlFor,
  children,
  className,
}: {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      {label ? (
        <label className="label" htmlFor={htmlFor}>
          {label}
          {required ? <span className="text-[var(--color-danger)] ms-0.5">*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="mt-1 text-[11.5px] text-[var(--color-danger)]">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[11.5px] leading-snug text-[var(--color-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean };

export function Input({ className, invalid, ...rest }: InputProps) {
  return <input className={cn("input", invalid && "input-invalid", className)} {...rest} />;
}

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean };

export function Textarea({ className, invalid, ...rest }: TextareaProps) {
  return <textarea className={cn("input", invalid && "input-invalid", className)} {...rest} />;
}

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean };

export function Select({ className, invalid, children, ...rest }: SelectProps) {
  return (
    <select className={cn("input", invalid && "input-invalid", className)} {...rest}>
      {children}
    </select>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  description,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: React.ReactNode;
  description?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label className={cn("flex items-start gap-2.5 cursor-pointer select-none", disabled && "opacity-60 cursor-not-allowed", className)}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent)] cursor-pointer"
      />
      <span className="min-w-0">
        <span className="block text-[12.5px] leading-snug text-[var(--color-ink)]">{label}</span>
        {description ? <span className="block text-[11.5px] leading-snug text-[var(--color-muted)]">{description}</span> : null}
      </span>
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label?: string;
  description?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        {label ? <p className="text-[13px] font-medium text-[var(--color-ink)]">{label}</p> : null}
        {description ? <p className="text-[11.5px] text-[var(--color-muted)] leading-snug">{description}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full border transition-colors duration-200",
          checked
            ? "bg-[var(--color-accent)] border-[var(--color-accent)]"
            : "bg-[var(--color-canvas)] border-[var(--color-line-strong)]",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-all duration-200",
            checked ? "start-[18px]" : "start-0.5",
            checked ? "bg-[var(--color-accent-ink)]" : "bg-[var(--color-muted)]",
          )}
        />
      </button>
    </div>
  );
}
