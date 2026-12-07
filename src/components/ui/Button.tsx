import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary:
    "bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-strong)] shadow-[0_1px_2px_rgba(0,0,0,0.12)] border border-transparent",
  secondary:
    "bg-[var(--color-raised)] text-[var(--color-ink)] border border-[var(--color-line)] hover:border-[var(--color-line-strong)] hover:bg-[var(--color-surface)]",
  outline:
    "bg-transparent text-[var(--color-ink)] border border-[var(--color-line-strong)] hover:bg-[var(--color-raised)]",
  ghost: "bg-transparent text-[var(--color-ink-soft)] hover:bg-[var(--color-raised)] hover:text-[var(--color-ink)] border border-transparent",
  danger:
    "bg-[var(--color-danger)] text-white hover:brightness-95 border border-transparent",
};

const sizes: Record<Size, string> = {
  sm: "h-7 px-2.5 text-[12px] rounded-md gap-1.5",
  md: "h-9 px-3.5 text-[13px] rounded-lg gap-2",
  lg: "h-11 px-5 text-[14px] rounded-lg gap-2",
  icon: "h-8 w-8 rounded-lg justify-center",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: React.ReactNode;
  iconEnd?: React.ReactNode;
}

export function Button({
  variant = "secondary",
  size = "md",
  loading,
  icon,
  iconEnd,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center font-medium transition-[background-color,border-color,color,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-55 select-none whitespace-nowrap",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 size={size === "sm" ? 13 : 15} className="animate-spin" /> : icon}
      {children}
      {!loading && iconEnd}
    </button>
  );
}
