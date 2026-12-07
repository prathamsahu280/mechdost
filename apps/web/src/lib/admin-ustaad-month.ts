/**
 * Admin → Ustaad of the Month helpers (founder 2026-12-08; spec 23 § 9.8): the month list of the picker (IST, newest
 * first) and the Instagram image download. The image is drawn server-side by the web route
 * `/api/ustaad-month-image` (next/og), which reads the award from the API with the admin's own token, so the API
 * decides who may see it; the browser saves the PNG under a plain name.
 */
import { istMonthOf, previousIstMonth } from '@mechdost/shared/ustaad/recognition';

/** The current IST month and the `count - 1` before it, newest first. */
export function monthOptions(now: Date, count: number): string[] {
  const out = [istMonthOf(now)];
  while (out.length < count) out.push(previousIstMonth(out[out.length - 1] ?? istMonthOf(now)));
  return out;
}

export const MONTH_IMAGE_SIZES = {
  portrait: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
} as const;
export type MonthImageFormat = keyof typeof MONTH_IMAGE_SIZES;

export const isMonthImageFormat = (v: string | null): v is MonthImageFormat =>
  v === 'portrait' || v === 'square';

/** Fetch the PNG with the admin's token and save it; false when it did not come. */
export async function downloadMonthImage(
  locale: string,
  awardId: string,
  format: MonthImageFormat,
): Promise<boolean> {
  const { currentIdToken } = await import('./auth/firebase-client');
  const token = await currentIdToken(locale);
  if (!token) return false;
  let res: Response;
  try {
    res = await fetch(`/api/ustaad-month-image?award=${encodeURIComponent(awardId)}&format=${format}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
  } catch {
    return false;
  }
  if (!res.ok || res.headers.get('content-type') !== 'image/png') return false;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `ustaad-of-the-month-${format}.png`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
  return true;
}
