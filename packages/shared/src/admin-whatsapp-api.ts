/**
 * Answers of `GET /v1/admin/analytics/whatsapp` (counts only, the same for everybody who may open it) and of
 * `GET /v1/admin/analytics/whatsapp/people` (one row per number, masked for everybody who is not an owner). Admin → Analytics →
 * WhatsApp, founder 2026-12-25; what is counted: `packages/db/src/repo/whatsapp-report.ts`, spec 12 "WhatsApp report".
 */
import { z } from 'zod';
import { MASKED_PHONE } from './contact-mask';
import { WA_PEOPLE_FILTERS, WA_RECEIVED_KINDS, WA_RESULTS } from './whatsapp-report';

const Count = z.number().int().min(0);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const WhatsappQuerySchema = z.object({ from: Day.optional(), to: Day.optional() }).strict();

/** Rows of the list of people: a short first page, so that the screen stays calm, then more at a time. */
export const WHATSAPP_PEOPLE_FIRST = 10;
export const WHATSAPP_PEOPLE_PAGE = 25;
export const WhatsappPeopleQuerySchema = z
  .object({
    from: Day.optional(),
    to: Day.optional(),
    filter: z.enum(WA_PEOPLE_FILTERS).default('all'),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(WHATSAPP_PEOPLE_PAGE),
  })
  .strict();

/** Our updates (template messages of the outbox). `messages` = delivered + failed + still on the way. */
const Sent = z.object({ messages: Count, people: Count, delivered: Count, read: Count, failed: Count });
export type WhatsappSent = z.infer<typeof Sent>;

export const WhatsappReportDto = z.object({
  range: z.object({ from: Day, to: Day, days: z.number().int().min(1) }),
  /** To customers and partners. */
  sent: Sent,
  /** From everybody but our own team. `answered` = got an automatic answer. */
  received: z.object({
    messages: Count,
    people: Count,
    withAccount: Count,
    withoutAccount: Count,
    answered: Count,
  }),
  /** Our own team: numbers of staff accounts and numbers that got a staff alert. In none of the figures above. */
  staff: Sent.extend({ received: Count }),
  /** Every day of the range, oldest first, without our own team. */
  days: z.array(z.object({ day: Day, sent: Count, received: Count })),
  /** One row per message type, most messages first; the ones to our own team apart. */
  types: z.array(
    Sent.extend({
      template: z.string().max(80),
      staff: z.boolean(),
      billable: Count,
      /** Meta's pricing categories as Meta reported them (codes); empty while it has reported none. */
      categories: z.array(z.string().max(40)),
    }),
  ),
  /** What became of the messages received; the parts add up to `received.messages`. */
  results: z.array(z.object({ result: z.enum(WA_RESULTS), messages: Count })),
  /** Set when the range starts before the day from which incoming messages are still kept: that day. */
  receivedSince: Day.nullable(),
});
export type WhatsappReport = z.infer<typeof WhatsappReportDto>;

const Person = z.object({
  /** Id of the newest row behind this line. Not made from the number. */
  id: z.uuid(),
  account: z.boolean(),
  staff: z.boolean(),
  /** Our updates that did not fail; `failed` are the others. Somebody with none in `sent` was never reached. */
  sent: Count,
  failed: Count,
  received: Count,
  answered: Count,
  firstAt: z.string(),
  lastAt: z.string(),
  last: z.discriminatedUnion('by', [
    z.object({ by: z.literal('us'), template: z.string().max(80) }),
    z.object({ by: z.literal('them'), kind: z.enum(WA_RECEIVED_KINDS) }),
  ]),
});

const FullPerson = Person.extend({ phone: z.string().max(20), name: z.string().nullable() });
const MaskedPerson = Person.extend({ phone: z.string().regex(MASKED_PHONE), name: z.null() });

/**
 * `full`: an owner. `masked`: everybody else, and the shape itself refuses a full number and a name. `off`: the list is switched off
 * (setting `whatsapp.people_list`), so it carries nobody. No `z.never()` for that: the API description cannot say it, and one shape
 * it cannot say leaves the whole description empty.
 */
export const WhatsappPeopleDto = z.discriminatedUnion('access', [
  z.object({
    access: z.literal('full'),
    items: z.array(FullPerson),
    nextCursor: z.string().nullable(),
  }),
  z.object({
    access: z.literal('masked'),
    items: z.array(MaskedPerson),
    nextCursor: z.string().nullable(),
  }),
  z.object({ access: z.literal('off'), items: z.array(MaskedPerson).max(0), nextCursor: z.null() }),
]);
export type WhatsappPeople = z.infer<typeof WhatsappPeopleDto>;
export type WhatsappPerson = WhatsappPeople['items'][number];
