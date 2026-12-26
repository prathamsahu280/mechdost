import type { PublicOffer } from '@mechdost/shared/coupon-api';

export interface FirstOrderOffer {
  id: string;
  /** The coupon's own name in the page language ("Launch offer"). */
  title: string;
  /** Its conditions in the page language, or null. */
  terms: string | null;
  amountPaise: number;
  /** 0 = any order. */
  minimumPaise: number;
  /** When it stops (ISO), or null. */
  endsAt: string | null;
}

/**
 * The first order offer that may be advertised (founder 2026-12-23, spec 03 "First order offer"), out of the public
 * offers list. It is an ordinary coupon of Admin -> Coupons, so the list already says whether it runs now, in this city;
 * this only picks the one whose promise fits the line "₹X off your first order": a rupee amount on every product, taken
 * off by itself. None running, ended since the list was read, or the list could not be read: null, and nothing is promised.
 */
export function firstOrderOffer(
  offers: readonly PublicOffer[] | null,
  now: Date = new Date(),
): FirstOrderOffer | null {
  const fits = (offers ?? []).filter(
    (o) =>
      o.automatic &&
      o.firstOrderOnly &&
      o.kind === 'flat' &&
      o.categoryName === null &&
      (o.endsAt === null || new Date(o.endsAt) > now),
  );
  const [best] = fits.toSorted((a, b) => b.value - a.value);
  return best
    ? {
        id: best.id,
        title: best.title,
        terms: best.terms,
        amountPaise: best.value,
        minimumPaise: best.minSubtotalPaise,
        endsAt: best.endsAt,
      }
    : null;
}

/** The words for an end: the day, the day and the hour, or "today" (locale files, `home.firstOrder`). */
export const offerUntilKey = (end: { time: string | null; today: boolean }) =>
  end.today
    ? end.time === null
      ? ('endsToday' as const)
      : ('endsTodayAt' as const)
    : end.time === null
      ? ('until' as const)
      : ('untilTime' as const);

const DAY_MS = 86_400_000;
/** Closer than this, the day and the month say which one is meant ("till 5 January"). */
const YEAR_NEEDED_MS = 300 * DAY_MS;
const inIst = (date: Date, tag: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(tag, { ...options, timeZone: 'Asia/Kolkata' }).format(date);

/**
 * An end in words, India time: the day, the hour only when the offer stops before the day does (11:59 pm is the whole day), and
 * whether that day is today.
 */
export function offerEnd(
  endsAt: string,
  locale: string,
  now: Date = new Date(),
): { day: string; time: string | null; today: boolean } {
  const end = new Date(endsAt);
  const tag = locale === 'hi' ? 'hi-IN' : 'en-IN';
  const day = (date: Date) => inIst(date, 'en-CA', { dateStyle: 'short' });
  const clock = inIst(end, 'en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return {
    day: inIst(end, tag, {
      day: 'numeric',
      month: 'long',
      ...(end.getTime() - now.getTime() > YEAR_NEEDED_MS ? { year: 'numeric' } : {}),
    }),
    time: clock === '23:59' ? null : inIst(end, tag, { hour: 'numeric', minute: '2-digit' }),
    today: day(end) === day(now),
  };
}
