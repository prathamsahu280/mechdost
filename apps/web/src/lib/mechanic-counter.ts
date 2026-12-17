import type { UstaadLevel } from '@mechdost/shared/ustaad/codes';
import { AUTH_MODE } from '@/lib/auth/mode';
import { onAccountChange } from '@/lib/auth/account-switch';

/**
 * What a signed-in mechanic sees on the header chip, the account menu head and the home "Mechanic counter" (founder
 * 2026-12-08, PROPOSED; spec 23 § 4c). Built only from reads that already exist: `GET /ustaad/me/card` (level, Hunar
 * Points), the jobs list, the "unanswered" question list and the monthly city leaderboard (`me.rank`). Nothing new on
 * the server. The browser demo (no API) uses the labelled sample network (`demo/ustaad.ts`) and a sample card.
 * Loaded once per page load and shared by every surface (one card call, not three).
 */

export interface CounterJob {
  code: string;
  title: string;
  areaLabel: string;
  areaLabelHi: string | null;
  payMinPaiseMonth: number;
  payMaxPaiseMonth: number;
}

export interface MechanicCard {
  level: UstaadLevel;
  hunar: number;
  /** The ring toward the next level (real rule counts from the card); null = nothing to show. */
  next: { level: UstaadLevel | null; fraction: number } | null;
}

export type MechanicCounter =
  | {
      state: 'member';
      sample: boolean;
      card: MechanicCard;
      rank: number | null;
      jobs: { items: CounterJob[]; more: boolean };
      questions: { count: number; more: boolean };
    }
  /** Approved (or not yet a member): the card answers no; the counter offers to join instead. */
  | { state: 'not_member' };

/** The sample card of the browser demo (Ramesh Sahu, the demo network's "me"). */
const DEMO_CARD: MechanicCard = { level: 'pakka', hunar: 340, next: { level: 'bada', fraction: 0.6 } };
const DEMO_RANK = 4;

let cardPromise: Promise<MechanicCard | null> | null = null;
let cardLocale: string | null = null;

/** The member's level and Hunar Points, or null when not a member (or the network is unreachable). Cached per load. */
export function loadMechanicCard(locale: string): Promise<MechanicCard | null> {
  if (cardPromise && cardLocale === locale) return cardPromise;
  cardLocale = locale;
  cardPromise =
    AUTH_MODE !== 'firebase'
      ? Promise.resolve(DEMO_CARD)
      : import('@/lib/ustaad/identity-api')
          .then(async (api) => {
            const r = await api.fetchMyCard(locale);
            if (!r.ok) return null;
            const { nextLevelFraction } = await import('@/lib/ustaad/card');
            return { level: r.data.current, hunar: r.data.izzat, next: nextLevelFraction(r.data) };
          })
          .catch(() => null);
  return cardPromise;
}

/** Forget the cached card (sign-out, account switch). */
export function forgetMechanicCard(): void {
  cardPromise = null;
  cardLocale = null;
}

// Another person: nothing of the previous one is kept (the page also loads fully again, `account-switch.ts`).
onAccountChange(forgetMechanicCard);

/** Everything the home counter shows; each part fails on its own (an empty list, a missing rank), never the band. */
export async function loadMechanicCounter(locale: string): Promise<MechanicCounter> {
  const card = await loadMechanicCard(locale);
  if (!card) return { state: 'not_member' };
  const [{ ustaadClient }, recognition] = await Promise.all([
    import('@/lib/ustaad/client'),
    AUTH_MODE === 'firebase' ? import('@/lib/ustaad/recognition') : Promise.resolve(null),
  ]);
  const client = await ustaadClient(locale);
  const [jobs, questions, board] = await Promise.all([
    client.jobs(null, null).catch(() => null),
    client.questions('unanswered', null).catch(() => null),
    recognition
      ? recognition.fetchBoard(locale, { period: 'month', scope: 'city', city: null }).catch(() => null)
      : Promise.resolve(null),
  ]);
  const open = jobs?.ok ? jobs.data.items.filter((j) => j.status === 'open' && !j.mine) : [];
  return {
    state: 'member',
    sample: client.sample,
    card,
    rank: recognition ? (board?.ok ? (board.data.me?.rank ?? null) : null) : DEMO_RANK,
    jobs: {
      items: open.slice(0, 2).map((j) => ({
        code: j.code,
        title: j.title,
        areaLabel: j.areaLabel,
        areaLabelHi: j.areaLabelHi,
        payMinPaiseMonth: j.payMinPaiseMonth,
        payMaxPaiseMonth: j.payMaxPaiseMonth,
      })),
      more: open.length > 2 || (jobs?.ok === true && jobs.data.next !== null),
    },
    questions: questions?.ok
      ? { count: questions.data.items.length, more: questions.data.nextCursor !== null }
      : { count: 0, more: false },
  };
}

/** "₹14,000–₹18,000" from paise (integer paise in, whole rupees out). */
export function payRange(minPaise: number, maxPaise: number, locale: string): string {
  const f = new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  });
  const min = f.format(Math.round(minPaise / 100));
  return minPaise === maxPaise ? min : `${min}–${f.format(Math.round(maxPaise / 100))}`;
}
