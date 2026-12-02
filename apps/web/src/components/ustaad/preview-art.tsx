/**
 * Line drawings for the Mechanic Network placeholder (founder 2026-12-02: "we need to tempt the users … actually show
 * them something that would attract them"). Workshop-manual style in theme tokens only (fill and stroke classes, so
 * light and dark follow the theme); no images, no brand look-alikes, no `id`/`defs` (the posts are drawn more than
 * once). Every drawing sits inside the `aria-hidden` + `inert` sample, so none of them carries a name of its own.
 */

const ART = 'mx-auto block h-auto w-full';

/** A front brake disc with caliper: scored and with a worn pad (`worn`), or skimmed with a new pad. */
export function BrakeDiscArt({ worn }: { worn: boolean }) {
  return (
    <svg viewBox="0 0 160 120" className={`${ART} max-w-[200px]`} aria-hidden="true" focusable="false">
      <circle cx="80" cy="60" r="44" className="fill-surface stroke-muted" strokeWidth="2" />
      <circle cx="80" cy="60" r="36" className="fill-none stroke-line" strokeWidth="1" />
      {worn ? (
        <g className="fill-none stroke-error" strokeWidth="1.2" strokeLinecap="round">
          <circle cx="80" cy="60" r="31" strokeDasharray="7 3 14 4" />
          <circle cx="80" cy="60" r="34" strokeDasharray="3 5 9 2" />
          <circle cx="80" cy="60" r="39" strokeDasharray="11 4 5 6" />
          <circle cx="80" cy="60" r="41.5" strokeDasharray="2 7 6 3" />
        </g>
      ) : (
        <path
          d="M42.4 42.6 A40 40 0 0 1 62.8 23.8"
          className="fill-none stroke-success"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      )}
      <g className="fill-surface-alt stroke-muted" strokeWidth="1">
        <circle cx="108" cy="60" r="1.8" />
        <circle cx="99.8" cy="79.8" r="1.8" />
        <circle cx="80" cy="88" r="1.8" />
        <circle cx="60.2" cy="79.8" r="1.8" />
        <circle cx="52" cy="60" r="1.8" />
        <circle cx="60.2" cy="40.2" r="1.8" />
        <circle cx="80" cy="32" r="1.8" />
        <circle cx="99.8" cy="40.2" r="1.8" />
      </g>
      <circle cx="80" cy="60" r="17" className="fill-surface-alt stroke-muted" strokeWidth="1.5" />
      <circle cx="80" cy="60" r="6" className="fill-surface stroke-muted" strokeWidth="1.5" />
      <g className="fill-surface stroke-muted" strokeWidth="1">
        <circle cx="80" cy="49" r="2.2" />
        <circle cx="90.5" cy="56.6" r="2.2" />
        <circle cx="86.5" cy="68.9" r="2.2" />
        <circle cx="73.5" cy="68.9" r="2.2" />
        <circle cx="69.5" cy="56.6" r="2.2" />
      </g>
      {/* Caliper on the disc edge, with its pad: thin and worn, or full. */}
      <path
        d="M116 32h12a7 7 0 0 1 7 7v42a7 7 0 0 1-7 7h-12a4 4 0 0 1-4-4V36a4 4 0 0 1 4-4z"
        className="fill-accent stroke-accent"
        strokeWidth="1"
      />
      <rect
        x={worn ? 109.5 : 106}
        y="40"
        width={worn ? 2.5 : 6}
        height="40"
        rx="1.2"
        className={worn ? 'fill-error' : 'fill-success'}
      />
    </svg>
  );
}

/** A wheel with its five nuts numbered in the star order, the star drawn between them, and a torque wrench. */
export function WheelStarArt() {
  return (
    <svg viewBox="0 0 320 140" className={`${ART} max-w-[400px]`} aria-hidden="true" focusable="false">
      <circle cx="90" cy="70" r="58" className="fill-muted" />
      <circle
        cx="90"
        cy="70"
        r="53"
        className="fill-none stroke-surface-alt"
        strokeWidth="4"
        strokeDasharray="3 6"
        opacity="0.45"
      />
      <circle cx="90" cy="70" r="40" className="fill-surface-alt stroke-muted" strokeWidth="1.5" />
      <circle cx="90" cy="70" r="12" className="fill-surface stroke-muted" strokeWidth="1.5" />
      <path
        d="M90 44 L105.3 91 L65.3 62 L114.7 62 L74.7 91 Z"
        className="fill-none stroke-accent"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeDasharray="5 3"
      />
      <g className="fill-surface stroke-ink" strokeWidth="1.5">
        <circle cx="90" cy="44" r="7" />
        <circle cx="105.3" cy="91" r="7" />
        <circle cx="65.3" cy="62" r="7" />
        <circle cx="114.7" cy="62" r="7" />
        <circle cx="74.7" cy="91" r="7" />
      </g>
      <g className="fill-ink" fontSize="9" fontWeight="800" textAnchor="middle" dominantBaseline="central">
        <text x="90" y="44">
          1
        </text>
        <text x="105.3" y="91">
          2
        </text>
        <text x="65.3" y="62">
          3
        </text>
        <text x="114.7" y="62">
          4
        </text>
        <text x="74.7" y="91">
          5
        </text>
      </g>
      {/* Torque wrench: socket head, dial, handle. */}
      <g transform="rotate(-18 236 74)">
        <rect
          x="176"
          y="67"
          width="128"
          height="14"
          rx="7"
          className="fill-surface stroke-muted"
          strokeWidth="1.5"
        />
        <rect x="268" y="67" width="36" height="14" rx="7" className="fill-accent" />
        <circle cx="176" cy="74" r="15" className="fill-surface-alt stroke-muted" strokeWidth="1.5" />
        <circle cx="176" cy="74" r="6" className="fill-surface stroke-muted" strokeWidth="1.5" />
        <circle cx="226" cy="74" r="11" className="fill-surface stroke-ink" strokeWidth="1.5" />
        <path d="M226 74 L232 68" className="stroke-accent" strokeWidth="2" strokeLinecap="round" />
        <g className="stroke-muted" strokeWidth="1">
          <path d="M218 74h2M232 74h2M226 66v2" />
        </g>
      </g>
    </svg>
  );
}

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
