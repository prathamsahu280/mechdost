import { sql, type SQL } from 'drizzle-orm';
import type { WhatsappPeople, WhatsappReport, WhatsappSent } from '@mechdost/shared/admin-whatsapp-api';
import { analyticsDays, shiftDate, type AnalyticsRange } from '@mechdost/shared/analytics-range';
import { maskPhone } from '@mechdost/shared/contact-mask';
import { istDateString } from '@mechdost/shared/time';
import { whatsAppSwitchKey, WHATSAPP_TEMPLATES } from '@mechdost/shared/whatsapp';
import {
  WA_RESULTS,
  waResultOf,
  type WaPeopleFilter,
  type WaReceivedKind,
} from '@mechdost/shared/whatsapp-report';
import { auditLog } from '../schema';
import { readOnlyReport } from './analytics';
import { STAFF_USERS } from './audience';
import { decodeCursor, encodeCursor, pageSize } from './cursor';
import { OUTBOX_SKIPPED } from './notify';
import type { Tx } from './orders';
import { globalFlagSetting, globalIntSetting } from './settings-admin';
import { num, rowsOf } from './sql-rows';

/**
 * Admin → Analytics → WhatsApp (founder 2026-12-25: "which all users the whatsapp sent a message to, and how many users communicated
 * or texted it"). Two reads over a range of Indian days, spec 12 "WhatsApp report":
 *
 * - **Sent** is `notification_outbox`, channel whatsapp: every message we started. It counts once WhatsApp took it (`sent_at`) or
 *   refused it for good (`failed`, by the time the row was made). What waits and what was held back on purpose was not sent.
 * - **Received** is `whatsapp_ai_replies` (a row per message that reached the assistant), and messages that went straight to a support
 *   request (`ticket_messages`). A message can stand in both; Meta's id joins them and it counts once, with its first row.
 * - The assistant's answers are not in "sent": they are on the receiving side, as `answered`.
 * - **Our own team** is split off by number: a staff account's, or one that got a staff alert in the range.
 * - Not in any table with a number, so not counted: taps on staff alert buttons, reactions, "START NOTIFICATIONS", and system alerts
 *   that go to the owners without the outbox.
 *
 * Nothing is stored and no message text is read. The first read carries counts only. The second lists people: the caller says whether
 * the viewer may see numbers in full, everybody else gets them masked here, without a name; full numbers read leave an audit row.
 *
 * Indexes: `outbox_whatsapp_sent_idx`, `outbox_failed_created_idx`, `whatsapp_ai_replies_created_idx`, `ticket_messages_external_uq`
 * (its channel), and `whatsapp_ai_replies_event_uq`, `webhook_events_pkey`, `users_phone_active_uq` for the lookups.
 */
const IST = sql.raw(`'Asia/Kolkata'`);
const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;
/** What a support request's Meta id is called on the assistant's side: `event_id` = 'wa:' and the id. */
const EVENT_OF_TICKET = sql.raw(`'wa:' || m.external_id`);

const TEAM_TEMPLATES = sql.join(
  Object.entries(WHATSAPP_TEMPLATES)
    .filter(([, t]) => t.audience === 'staff' || t.audience === 'staff_alert')
    .map(([key]) => sql`${key}`),
  sql`, `,
);

/** A message that exists in two forms (with a picture, without) is one type, under the event whose switch and name it follows. */
const TEMPLATE = sql`case o.template_key ${sql.join(
  Object.keys(WHATSAPP_TEMPLATES)
    .filter((key) => whatsAppSwitchKey(key) !== key)
    .map((key) => sql`when ${key} then ${whatsAppSwitchKey(key)}`),
  sql` `,
)} else o.template_key end`;

/** `upd`: what we sent. `inc`: what we received. `who`: every number of both, its account and whether it is our own team. */
function messages(range: AnalyticsRange): SQL {
  const { fromInstant, toInstant } = analyticsDays(range);
  const within = (column: string) =>
    sql`${sql.raw(column)} >= ${ts(fromInstant)} and ${sql.raw(column)} < ${ts(toInstant)}`;
  return sql`${STAFF_USERS},
    upd as (
      select o.id, o.recipient as phone, o.sent_at as at, ${TEMPLATE} as template, o.delivered_at is not null as delivered,
        o.read_at is not null as read, o.status = 'failed' and o.delivered_at is null as failed, o.billable is true as billable,
        o.pricing_category as category, o.template_key in (${TEAM_TEMPLATES}) as alert
      from notification_outbox o
      where o.channel = 'whatsapp' and ${within('o.sent_at')}
      union all
      select o.id, o.recipient, o.created_at, ${TEMPLATE}, false, false, true, false, null, o.template_key in (${TEAM_TEMPLATES})
      from notification_outbox o
      where o.channel = 'whatsapp' and o.status = 'failed' and o.sent_at is null and ${within('o.created_at')}
        and coalesce(o.last_error, '') not in ${OUTBOX_SKIPPED}
    ),
    inc as (
      select r.id, h.phone, r.created_at as at, true as job, r.outcome, r.status = 'sent' and r.provider_id is not null as answered,
        case r.kind when 'photo' then 'photo' when 'media' then 'media' else 'text' end as kind,
        -- One value, not "exists": looked up by its unique index for every row, never by reading the whole table once.
        (select true from ticket_messages m where m.channel = 'whatsapp' and m.external_id is not null
          and m.external_id = substr(r.event_id, 4)) is true as ticket,
        (select w.type from webhook_events w where w.id = r.event_id) is not distinct from 'optout' as stop
      from whatsapp_ai_replies r join whatsapp_ai_threads h on h.id = r.thread_id
      where ${within('r.created_at')}
      union all
      select m.id, coalesce(a.phone, k.guest_phone, b.phone), m.created_at, false, null, false, 'support', true, false
      from ticket_messages m join support_tickets k on k.id = m.ticket_id
      left join users a on a.id = m.author_user_id left join users b on b.id = k.user_id
      where m.channel = 'whatsapp' and m.external_id is not null and m.author_role in ('customer', 'guest')
        and ${within('m.created_at')}
        and not exists (select 1 from whatsapp_ai_replies r where r.event_id = ${EVENT_OF_TICKET})
    ),
    who as (
      select p.phone, coalesce(u.proven, false) as account, case when u.proven then u.name end as name,
        p.alerted or coalesce(u.staff, false) as staff
      from (
        select phone, bool_or(alert) as alerted
        from (select phone, alert from upd union all select phone, false from inc) x where phone is not null group by phone
      ) p
      left join lateral (
        select v.name, v.phone_verified_at is not null as proven,
          exists (select 1 from staff_users s where s.user_id = v.id) as staff
        from users v where v.phone = p.phone and v.deleted_at is null limit 1
      ) u on true
    )`;
}

const SENT_FIGURES = sql.raw(`'messages', count(*), 'people', count(distinct phone) filter (where not failed),
  'delivered', count(*) filter (where delivered), 'read', count(*) filter (where read), 'failed', count(*) filter (where failed)`);

interface ReportRow {
  sent: WhatsappSent;
  staff: WhatsappReport['staff'];
  received: { messages: number; people: number; known: number; answered: number };
  days: { day: string; sent: number; received: number }[] | null;
  types: WhatsappReport['types'] | null;
  results: { job: boolean; stop: boolean; ticket: boolean; outcome: string | null; n: number }[] | null;
}

export async function whatsappReport(
  db: Tx,
  input: { range: AnalyticsRange; now: Date; timeoutMs?: number },
): Promise<WhatsappReport> {
  return readOnlyReport(db, (tx) => reportIn(tx, input.range, input.now), input.timeoutMs);
}

async function reportIn(db: Tx, range: AnalyticsRange, now: Date): Promise<WhatsappReport> {
  const [r] = rowsOf<ReportRow>(
    await db.execute(sql`
      with ${messages(range)},
      s as (select upd.*, upd.alert or coalesce(who.staff, false) as staff from upd left join who on who.phone = upd.phone),
      i as (select inc.*, coalesce(who.staff, false) as staff, coalesce(who.account, false) as account
        from inc left join who on who.phone = inc.phone)
      select
        (select json_build_object(${SENT_FIGURES}) from s where not staff) as sent,
        (select json_build_object(${SENT_FIGURES}, 'received', (select count(*) from i where staff)) from s where staff) as staff,
        (select json_build_object('messages', count(*), 'people', count(distinct phone),
          'known', count(distinct phone) filter (where account), 'answered', count(*) filter (where answered))
          from i where not staff) as received,
        (select json_agg(d) from (
          select to_char(at at time zone ${IST}, 'YYYY-MM-DD') as day, count(*) filter (where ours) as sent,
            count(*) filter (where not ours) as received
          from (select at, true as ours from s where not staff union all select at, false from i where not staff) x group by 1
        ) d) as days,
        (select json_agg(y) from (
          select json_build_object('template', template, 'staff', staff, ${SENT_FIGURES},
            'billable', count(*) filter (where billable),
            'categories', coalesce(json_agg(distinct category) filter (where category is not null), '[]'::json)) as y
          from s group by template, staff order by staff, count(*) desc, template
        ) z) as types,
        (select json_agg(o) from (
          select job, stop, ticket, outcome, count(*) as n from i where not staff group by 1, 2, 3, 4
        ) o) as results`),
  );
  if (!r) throw new Error('whatsapp report returned nothing');

  const byDay = new Map((r.days ?? []).map((d) => [d.day, d]));
  const byResult = new Map(WA_RESULTS.map((result) => [result, 0]));
  for (const { n, ...message } of r.results ?? []) {
    const result = waResultOf(message);
    byResult.set(result, (byResult.get(result) ?? 0) + n);
  }
  // Rows of incoming messages go after this many days (`purgeWhatsAppAiReplies`): the day after is the first whole one.
  const keptDays = await globalIntSetting(db, 'assistant.log_retention_days');
  const keptFrom = shiftDate(istDateString(now), 1 - keptDays);

  return {
    range: { from: range.fromDate, to: range.toDate, days: range.days },
    sent: r.sent,
    received: {
      messages: r.received.messages,
      people: r.received.people,
      withAccount: r.received.known,
      withoutAccount: r.received.people - r.received.known,
      answered: r.received.answered,
    },
    staff: r.staff,
    days: analyticsDays(range).dates.map((day) => ({
      day,
      sent: byDay.get(day)?.sent ?? 0,
      received: byDay.get(day)?.received ?? 0,
    })),
    types: r.types ?? [],
    results: [...byResult]
      .filter(([, n]) => n > 0)
      .map(([result, n]) => ({ result, messages: n }))
      .sort((a, b) => b.messages - a.messages),
    receivedSince: range.fromDate < keptFrom ? keptFrom : null,
  };
}

/** "We sent" is "people reached" of the figures: somebody whose every message failed is only under `all`, or under what they wrote. */
const MATCHES = {
  all: 'true',
  sent: 'g.sent > 0',
  received: 'g.received > 0',
  both: 'g.sent > 0 and g.received > 0',
} as const satisfies Record<WaPeopleFilter, string>;

/**
 * One row per number, whoever was last in touch first. `full` = the viewer may read contact details (`customers:read_pii` for every
 * city, the owners); the API decides it, never the browser. The cursor and the row's id are the id of the newest message row: they
 * leave the building, and neither a number nor Meta's message id (which has the number inside) may do that.
 */
export async function whatsappPeople(
  db: Tx,
  input: {
    range: AnalyticsRange;
    filter: WaPeopleFilter;
    cursor: string | null;
    limit: number;
    viewerId: string;
    full: boolean;
    timeoutMs?: number;
  },
): Promise<WhatsappPeople> {
  const { range, filter, full } = input;
  if (!(await globalFlagSetting(db, 'whatsapp.people_list')))
    return { access: 'off', items: [], nextCursor: null };
  const limit = pageSize(input.limit, 25, 100);
  const from = input.cursor ? decodeCursor(input.cursor, 'timestamp') : null;
  const after = from ? sql`and (g.last_at, g.last_id) < (${from.k}::timestamptz, ${from.id}::uuid)` : sql``;
  const iso = (column: string) =>
    sql.raw(`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);
  const rows = await readOnlyReport(
    db,
    async (tx) =>
      rowsOf<{
        id: string;
        phone: string;
        name: string | null;
        account: boolean;
        staff: boolean;
        sent: unknown;
        failed: unknown;
        received: unknown;
        answered: unknown;
        firstAt: string;
        lastAt: string;
        key: string;
        template: string | null;
        kind: WaReceivedKind | null;
      }>(
        await tx.execute(sql`
          with ${messages(range)},
          m as (
            select phone, at, id, template, failed, null as kind, false as answered from upd where phone is not null
            union all
            select phone, at, id, null, false, kind, answered from inc where phone is not null
          ),
          g as (
            select phone, (count(template) filter (where not failed))::int as sent, (count(*) filter (where failed))::int as failed,
              count(kind)::int as received,
              (count(*) filter (where answered))::int as answered, min(at) as first_at, max(at) as last_at,
              (array_agg(id order by at desc, id desc))[1] as last_id,
              (array_agg(template order by at desc, id desc))[1] as template,
              (array_agg(kind order by at desc, id desc))[1] as kind
            from m group by phone
          )
          select g.last_id as "id", g.phone, who.name, who.account, who.staff, g.sent, g.failed, g.received, g.answered,
            ${iso('g.first_at')} as "firstAt", ${iso('g.last_at')} as "lastAt", g.last_at::text as "key", g.template, g.kind
          from g join who on who.phone = g.phone
          where ${sql.raw(MATCHES[filter])} ${after}
          order by g.last_at desc, g.last_id desc
          limit ${limit + 1}`),
      ),
    input.timeoutMs,
  );
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const nextCursor = rows.length > limit && last ? encodeCursor({ k: last.key, id: last.id }) : null;
  const facts = (r: (typeof rows)[number]) => ({
    id: r.id,
    account: r.account,
    staff: r.staff,
    sent: num(r.sent),
    failed: num(r.failed),
    received: num(r.received),
    answered: num(r.answered),
    firstAt: r.firstAt,
    lastAt: r.lastAt,
    last:
      r.template === null
        ? ({ by: 'them', kind: r.kind ?? 'support' } as const)
        : ({ by: 'us', template: r.template } as const),
  });
  if (!full)
    return {
      access: 'masked',
      items: page.map((r) => ({ ...facts(r), phone: maskPhone(r.phone) ?? '', name: null })),
      nextCursor,
    };
  // Written before the numbers leave: who, which list, how many. Never a number or a name.
  if (page.length > 0)
    await db.insert(auditLog).values({
      actorUserId: input.viewerId,
      actorRole: 'admin',
      action: 'whatsapp.numbers_viewed',
      entity: 'whatsapp',
      after: { filter, from: range.fromDate, to: range.toDate, count: page.length },
    });
  return {
    access: 'full',
    items: page.map((r) => ({ ...facts(r), phone: r.phone, name: r.name })),
    nextCursor,
  };
}
