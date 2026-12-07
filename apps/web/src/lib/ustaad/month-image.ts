/**
 * Ustaad of the Month share image sizes (spec 23 § 9.8). Plain constants with no browser imports, so the server route
 * `app/api/ustaad-month-image` and the admin screen share them (build fix 2026-12-08: the route imported them through
 * `admin-ustaad-month.ts`, which pulls the browser sign-in code into a server module).
 */
export const MONTH_IMAGE_SIZES = {
  portrait: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
} as const;
export type MonthImageFormat = keyof typeof MONTH_IMAGE_SIZES;

export const isMonthImageFormat = (v: string | null): v is MonthImageFormat =>
  v === 'portrait' || v === 'square';
