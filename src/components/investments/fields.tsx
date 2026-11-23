"use client";

import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Form fields for the investment screens: a label, the control, an optional hint
 * and an error. The error is tied to the control with aria-describedby and
 * aria-invalid, so screen readers announce it with the field.
 */
type FieldProps = {
  label: string;
  hint?: string;
  error?: string;
  /** "Check" notes: worth a look, but not stopping the save. */
  note?: string;
  className?: string;
};

function Messages({
  id,
  hint,
  error,
  note,
}: {
  id: string;
  hint?: string;
  error?: string;
  note?: string;
}) {
  return (
    <>
      {hint && (
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-destructive text-sm font-medium">
          {error}
        </p>
      )}
      {!error && note && (
        <p id={`${id}-note`} className="text-bullion text-sm">
          {note}
        </p>
      )}
    </>
  );
}

function describedBy(id: string, p: FieldProps) {
  return (
    [p.hint && `${id}-hint`, p.error && `${id}-error`, !p.error && p.note && `${id}-note`]
      .filter(Boolean)
      .join(" ") || undefined
  );
}

export function TextField({
  value,
  onChange,
  type = "text",
  inputMode,
  placeholder,
  autoComplete,
  required,
  ...p
}: FieldProps & {
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "date" | "password";
  inputMode?: "decimal" | "text" | "numeric";
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
}) {
  const id = useId();
  return (
    <div className={cn("space-y-2", p.className)}>
      <label htmlFor={id} className="block text-sm font-medium">
        {p.label}
        {required && <span className="sr-only"> (required)</span>}
      </label>
      <Input
        id={id}
        type={type}
        inputMode={inputMode}
        placeholder={placeholder}
        autoComplete={autoComplete ?? "off"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={p.error ? true : undefined}
        aria-describedby={describedBy(id, p)}
        // Dates use the browser's picker; keep the dark scheme for its popup
        className={type === "date" ? "[color-scheme:dark]" : undefined}
      />
      <Messages id={id} hint={p.hint} error={p.error} note={p.note} />
    </div>
  );
}

export function SelectField<T extends string>({
  value,
  onChange,
  options,
  placeholder,
  ...p
}: FieldProps & {
  value: T | "";
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className={cn("space-y-2", p.className)}>
      <label htmlFor={id} className="block text-sm font-medium">
        {p.label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          aria-invalid={p.error ? true : undefined}
          aria-describedby={describedBy(id, p)}
          className="border-input bg-panel text-foreground focus-visible:border-bullion focus-visible:outline-bullion aria-invalid:border-destructive h-12 w-full appearance-none rounded-md border pr-10 pl-3.5 text-base focus-visible:outline-2 focus-visible:-outline-offset-1"
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
        />
      </div>
      <Messages id={id} hint={p.hint} error={p.error} note={p.note} />
    </div>
  );
}

export function TextAreaField({
  value,
  onChange,
  rows = 3,
  placeholder,
  ...p
}: FieldProps & {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className={cn("space-y-2", p.className)}>
      <label htmlFor={id} className="block text-sm font-medium">
        {p.label}
      </label>
      <textarea
        id={id}
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={p.error ? true : undefined}
        aria-describedby={describedBy(id, p)}
        className="border-input bg-panel text-foreground placeholder:text-muted-foreground focus-visible:border-bullion focus-visible:outline-bullion aria-invalid:border-destructive w-full rounded-md border px-3.5 py-3 text-base leading-relaxed focus-visible:outline-2 focus-visible:-outline-offset-1"
      />
      <Messages id={id} hint={p.hint} error={p.error} note={p.note} />
    </div>
  );
}

/** A message for the whole form: an error (red) or a note (gold). */
export function FormMessage({
  tone,
  children,
}: {
  tone: "error" | "note";
  children: React.ReactNode;
}) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-md border p-3 text-sm font-medium",
        tone === "error"
          ? "border-destructive/40 bg-destructive/10 text-destructive"
          : "border-bullion/40 bg-bullion/10 text-bullion",
      )}
    >
      {children}
    </p>
  );
}
