/**
 * Answer of `GET /v1/admin/analytics/links` (Admin → Analytics → Links, founder 2026-12-24): what each tagged link brought in a
 * range of Indian days. Counts and codes only. Visits, visitors and sign-ups are people who allowed analytics; orders, their value
 * and the goals are real rows of our own tables that the browser's event only points at (`packages/db/src/repo/links-report.ts`).
 */
import { z } from 'zod';
import { isUtmCode } from './first-touch';
import { LINK_GOALS, LINK_GROUPS } from './tracked-links';

/** A tag that is not on our own list is named only when this many people used it; the rest are one row together. */
export const LINKS_MIN_VISITORS = 3;
/** Tags not on our list named at most; the smaller ones join the row of the rest. */
export const LINKS_MAX_UNKNOWN = 40;

const Count = z.number().int().min(0);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** The address is public: only what the website itself would store ever reaches the screen. */
const Code = z.string().refine(isUtmCode, 'not a UTM code');
const Tag = Code.or(z.literal(''));

export const LinksQuerySchema = z.object({ from: Day.optional(), to: Day.optional() }).strict();

const LinkCounts = z.object({
  /** Browser tabs opened through the link. */
  visits: Count,
  /** Distinct devices among them. */
  visitors: Count,
  signUps: Count,
  /** Real orders, paid or cash on delivery, not cancelled. */
  orders: Count,
  orderPaise: Count,
  goals: z.record(z.enum(LINK_GOALS), Count),
});
export type LinkCounts = z.infer<typeof LinkCounts>;

export const LinksReportDto = z.object({
  range: z.object({ from: Day, to: Day, days: z.number().int().min(1) }),
  /** Most visits first, inside each group. */
  links: z.array(
    LinkCounts.extend({
      group: z.enum(LINK_GROUPS),
      source: Code,
      medium: Tag,
      campaign: Tag,
      content: Tag,
      /** Null = not on our list (`tracked-links.ts`): the screen shows the tags. */
      name: z.object({ en: z.string(), hi: z.string() }).nullable(),
    }),
  ),
  /** Tags too rare to name, together; `tags` = how many of them. Null when there are none. */
  other: LinkCounts.extend({ tags: Count }).nullable(),
  /** Everything in the range, with or without a link: the difference came some other way or refused analytics. */
  totals: z.object({ signUps: Count, orders: Count, orderPaise: Count }),
});
export type LinksReport = z.infer<typeof LinksReportDto>;
