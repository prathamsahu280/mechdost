/** Inline SVG icons of the Raipur pilot page (no icon library payload, server-rendered, decorative). */
const BASE = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  className: 'shrink-0',
  focusable: false,
} as const;

export function WhatsappIcon({ size = 20 }: { size?: number }) {
  return (
    <svg {...BASE} width={size} height={size}>
      <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z" />
    </svg>
  );
}

export function PhoneIcon({ size = 20 }: { size?: number }) {
  return (
    <svg {...BASE} width={size} height={size}>
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
    </svg>
  );
}

export function BatteryIcon({ size = 28 }: { size?: number }) {
  return (
    <svg {...BASE} width={size} height={size}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M7 7V4M17 7V4M7 13h3M15.5 11.5v3M14 13h3" />
    </svg>
  );
}

export function OilIcon({ size = 28 }: { size?: number }) {
  return (
    <svg {...BASE} width={size} height={size}>
      <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
    </svg>
  );
}

export function BearingIcon({ size = 28 }: { size?: number }) {
  return (
    <svg {...BASE} width={size} height={size}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" />
    </svg>
  );
}
