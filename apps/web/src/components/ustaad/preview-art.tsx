/**
 * Small icons for the Mechanic Network placeholder (lock, likes, comments, verified mark …) in theme tokens only (fill
 * and stroke classes, so light and dark follow the theme); no images, no `id`/`defs` (the posts repeat). The line
 * drawings of 2026-12-02 were replaced by real work photos on 2026-12-03 (founder). Every icon sits inside the
 * `aria-hidden` + `inert` sample, so none of them carries a name of its own.
 */

const ICON = 'size-4 shrink-0';

/** The verified mark: a shield with a tick. */
export function VerifiedMark({ className = ICON }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path
        d="M12 2.5l7.5 3v5.6c0 4.7-3.2 8.6-7.5 10.4-4.3-1.8-7.5-5.7-7.5-10.4V5.5z"
        className="fill-success"
      />
      <path
        d="M8.4 12.2l2.5 2.5 4.8-5"
        className="fill-none stroke-success-bg"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const LINE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

type PreviewIconName = 'like' | 'comment' | 'save' | 'helpful' | 'pin' | 'answers' | 'lock';

/** Small line icons for the counts row, the job card and the "join to read" locks. */
export function PreviewIcon({ name }: { name: PreviewIconName }) {
  const d: Record<PreviewIconName, string> = {
    lock: 'M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13z',
    like: 'M12 20s-7-4.4-7-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7 2.4C19 15.6 12 20 12 20z',
    comment: 'M4.5 5.5h15v10.5H10l-5.5 4z',
    save: 'M7 4h10v16l-5-3.8L7 20z',
    helpful:
      'M7 11v9H4v-9zM7 11l4-7c1.7 0 2.6 1.1 2.3 2.7L12.8 10H19a1.5 1.5 0 0 1 1.5 1.8l-1.4 6.6A2 2 0 0 1 17.2 20H7',
    pin: 'M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11zM12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z',
    answers: 'M5 6h14M5 12h14M5 18h9',
  };
  return (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" focusable="false" {...LINE}>
      <path d={d[name]} />
    </svg>
  );
}
