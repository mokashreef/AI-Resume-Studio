import { useState } from "react";
import { ChevronDown, GripVertical, Plus, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";

export function EntryCard({
  title,
  subtitle,
  badge,
  children,
  onRemove,
  onMoveUp,
  onMoveDown,
  defaultOpen = false,
}: {
  title: string;
  subtitle?: string;
  badge?: string;
  children: React.ReactNode;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  defaultOpen?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-raised)]">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <GripVertical size={14} className="shrink-0 text-[var(--color-line-strong)]" aria-hidden />
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="flex min-w-0 flex-1 items-center gap-2 text-start"
          aria-expanded={open}
        >
          <ChevronDown
            size={14}
            className={cn("shrink-0 text-[var(--color-muted)] transition-transform", open && "rotate-180")}
          />
          <span className="min-w-0">
            <span className="block truncate text-[12.5px] font-medium text-[var(--color-ink)]">
              {title || t("common.untitled")}
            </span>
            {subtitle ? <span className="block truncate text-[10.5px] text-[var(--color-muted)]">{subtitle}</span> : null}
          </span>
          {badge ? (
            <span className="badge ms-auto hidden bg-[var(--color-canvas)] text-[var(--color-muted)] sm:inline-flex">
              {badge}
            </span>
          ) : null}
        </button>
        <div className="flex shrink-0 items-center">
          {onMoveUp ? (
            <button
              type="button"
              onClick={onMoveUp}
              className="rounded p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-canvas)] hover:text-[var(--color-ink)]"
              aria-label={t("common.moveUp")}
            >
              <ArrowUp size={12} />
            </button>
          ) : null}
          {onMoveDown ? (
            <button
              type="button"
              onClick={onMoveDown}
              className="rounded p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-canvas)] hover:text-[var(--color-ink)]"
              aria-label={t("common.moveDown")}
            >
              <ArrowDown size={12} />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onRemove}
            className="rounded p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
            aria-label={t("common.remove")}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      {open ? <div className="border-t border-[var(--color-line)] p-3.5">{children}</div> : null}
    </div>
  );
}

export function StringListEditor({
  values,
  onChange,
  placeholder,
  addLabel,
  monospace,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  addLabel: string;
  monospace?: boolean;
}) {
  const update = (index: number, value: string) => {
    const next = [...values];
    next[index] = value;
    onChange(next);
  };
  return (
    <div className="space-y-1.5">
      {values.map((value, index) => (
        <div key={index} className="flex items-start gap-1.5">
          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--color-line-strong)]" />
          <textarea
            className={cn("input min-h-[34px] flex-1 py-1.5", monospace && "font-mono text-[12px]")}
            rows={1}
            value={value}
            placeholder={placeholder}
            onChange={(event) => update(index, event.target.value)}
          />
          <button
            type="button"
            onClick={() => onChange(values.filter((_, position) => position !== index))}
            className="mt-1 rounded p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
            aria-label="Remove"
          >
            <Trash2 size={12} />
          </button>
        </div>
      ))}
      <Button variant="ghost" size="sm" icon={<Plus size={12} />} onClick={() => onChange([...values, ""])}>
        {addLabel}
      </Button>
    </div>
  );
}

export function CommaListInput({
  values,
  onChange,
  placeholder,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState(values.join(", "));
  return (
    <Input
      value={text}
      placeholder={placeholder}
      onChange={(event) => {
        setText(event.target.value);
        onChange(
          event.target.value
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
        );
      }}
      onBlur={() => setText(values.join(", "))}
    />
  );
}
