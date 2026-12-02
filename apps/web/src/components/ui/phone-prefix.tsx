/**
 * The fixed "+91" in front of an Indian mobile number field (sign-up, partner applications): one look everywhere
 * (audit 2026-12-02: the seller form asked for the number without it). Pair it with the input in a
 * `flex items-stretch gap-2` row; the person types the 10 digits only.
 */
export function PhonePrefix({ className = '' }: { className?: string }) {
  return (
    <span
      data-phone-prefix
      className={`box-border inline-flex shrink-0 items-center rounded-input border border-input-border bg-surface-alt px-3 text-[16px] leading-6 font-bold text-ink ${className}`}
    >
      +91
    </span>
  );
}
