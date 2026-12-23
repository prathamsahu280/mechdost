import { ArrowUpRight } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { LocalLink } from './local-link';

const VARIANTS = {
  primary: 'bg-accent-button text-white hover:bg-accent-button-hover',
  /** The primary button with the calm shine (founder 2026-12-20); one per screen, on the main booking action only. */
  shine: 'bg-accent-button text-white hover:bg-accent-button-hover btn-shine',
  /** The second choice beside a primary button. */
  outline: 'border border-input-border bg-surface text-ink hover:bg-pill',
  outlineOnDark: 'border border-white/40 text-white hover:bg-white/10',
  whatsapp: 'bg-whatsapp text-white hover:brightness-95',
  quiet: 'text-ink underline-offset-4 hover:underline px-0',
} as const;

type Variant = keyof typeof VARIANTS;

/** The same shine for a plain `<button>` (see `.btn-shine` in globals.css). */
export const PRIMARY_SHINE =
  'press inline-flex min-h-11 items-center justify-center gap-2 rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover btn-shine focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

const base =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-button px-5 text-sm font-bold transition-colors duration-200';

function Label({ children, arrow }: { children: ReactNode; arrow: boolean }) {
  return (
    <>
      <span>{children}</span>
      {arrow ? <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} /> : null}
    </>
  );
}

/** Locale-aware internal link styled as a button (concept: 9px radius, bold, ↗ arrow). */
export function ButtonLink({
  variant = 'primary',
  arrow = true,
  className = '',
  children,
  ...props
}: ComponentProps<typeof LocalLink> & { variant?: Variant; arrow?: boolean }) {
  return (
    <LocalLink {...props} className={`${base} ${VARIANTS[variant]} ${className}`}>
      <Label arrow={arrow}>{children}</Label>
    </LocalLink>
  );
}

/** External link (WhatsApp, phone) styled as a button; `note` is read by screen readers only. */
export function ExternalButtonLink({
  variant = 'primary',
  arrow = true,
  note,
  className = '',
  children,
  ...props
}: ComponentProps<'a'> & { variant?: Variant; arrow?: boolean; note?: string }) {
  return (
    <a {...props} className={`${base} ${VARIANTS[variant]} ${className}`}>
      <Label arrow={arrow}>{children}</Label>
      {note ? <span className="sr-only"> ({note})</span> : null}
    </a>
  );
}
