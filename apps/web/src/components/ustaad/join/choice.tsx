import type { ReactNode } from 'react';

/** One big tappable choice (≥ 48 px): a native radio or checkbox inside a label, so keyboard and screen readers work. */
export function Choice({
  type,
  name,
  checked,
  onChange,
  title,
  hint,
  disabled,
  required,
}: {
  type: 'radio' | 'checkbox';
  name: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  hint?: string | undefined;
  disabled?: boolean;
  required?: boolean;
}) {
  return (
    <label
      className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-card border-2 px-4 py-3 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
        checked ? 'border-accent bg-accent/10' : 'border-line-card bg-surface'
      } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
    >
      <input
        type={type}
        name={name}
        checked={checked}
        disabled={disabled}
        aria-required={required ? true : undefined}
        onChange={onChange}
        className="mt-0.5 size-6 shrink-0 accent-[var(--color-accent-button)]"
      />
      <span className="grid gap-0.5">
        <span className="text-base font-bold text-ink">{title}</span>
        {hint ? <span className="text-sm text-ink-muted">{hint}</span> : null}
      </span>
    </label>
  );
}

export function Group({
  id,
  legend,
  error,
  children,
}: {
  id: string;
  legend: string;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <fieldset
      id={id}
      data-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      className="grid gap-3"
    >
      <legend className="mb-2 text-sm font-bold text-ink">{legend}</legend>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
