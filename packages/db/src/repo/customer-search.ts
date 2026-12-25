import { and, desc, eq, inArray, isNull, like, sql, type SQL } from 'drizzle-orm';
import { maskEmail, maskPhone, searchKind, type SearchKind } from '@mechdost/shared/contact-mask';
import {
  auditLog,
  coinAccounts,
  consents,
  orderGroups,
  orders,
  refunds,
  serviceRequests,
  supportTickets,
  users,
} from '../schema';
import { isOrder } from './analytics';
import { STAFF_USERS } from './audience';
import { decodeCursor, encodeCursor, pageSize } from './cursor';
import { NotFoundError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import type { Tx } from './orders';
import { num, rowsOf } from './sql-rows';

/**
 * Customer search and view for staff (design 2026-11-15, specs 08/13). Every lookup is bounded by an index: phone by
 * its last 10 digits (`users_phone_last10_idx`), email by the citext unique index, name by prefix
 * (`users_name_prefix_idx`), codes by their unique indexes. Results are capped at 20 and always masked; the view
 * unmasks contact details only for `customers:read_pii` and writes an audit row for each such view.
 */
export const SEARCH_LIMIT = 20;
const SECTION_LIMIT = 20;

export interface CustomerSearchResult {
  id: string;
  name: string | null;
  phoneMasked: string | null;
  emailMasked: string | null;
  status: string;
  createdAt: Date;
}

/** `%`, `_` and `\` in a typed name are literal characters, not wildcards. */
const likeEscape = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

async function codeOwners(db: Tx, code: string): Promise<string[]> {
  const prefix = code.split('-')[0];
  const rows =
    prefix === 'SR'
      ? await db
          .select({ id: serviceRequests.userId })
          .from(serviceRequests)
          .where(eq(serviceRequests.code, code))
      : prefix === 'REQ'
        ? await db
            .select({ id: supportTickets.userId })
            .from(supportTickets)
            .where(eq(supportTickets.code, code))
        : [
            ...(await db.select({ id: orders.userId }).from(orders).where(eq(orders.code, code))),
            ...(await db
              .select({ id: orderGroups.userId })
              .from(orderGroups)
              .where(eq(orderGroups.code, code))),
          ];
  return [...new Set(rows.flatMap((r) => (r.id ? [r.id] : [])))];
}

export async function searchCustomers(
  db: Tx,
  input: { q: string },
): Promise<{ kind: SearchKind; results: CustomerSearchResult[] }> {
  const parsed = searchKind(input.q);
  if (!parsed)
    throw new ValidationError(
      'Search by phone (10 digits), email, order, request or ticket code, or the start of a name',
      'SEARCH_QUERY',
    );
  const { kind, value } = parsed;
  const live = isNull(users.deletedAt);
  let where;
  if (kind === 'code') {
    const ids = await codeOwners(db, value);
    if (ids.length === 0) return { kind, results: [] };
    where = and(live, inArray(users.id, ids));
  } else if (kind === 'email') where = and(live, eq(users.email, value));
  else if (kind === 'phone') where = and(live, sql`right(${users.phone}, 10) = ${value}`);
  else where = and(live, like(sql`lower(${users.name})`, `${likeEscape(value)}%`));
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      phone: users.phone,
      email: users.email,
      status: users.status,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(where)
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(SEARCH_LIMIT);
  return {
    kind,
    results: rows.map((r) => ({
      id: r.id,
      name: r.name,
      phoneMasked: maskPhone(r.phone),
      emailMasked: maskEmail(r.email),
      status: r.status,
      createdAt: r.createdAt,
    })),
  };
}

/** Page size of the newest accounts: the default, and the most a caller may ask for. */
export const NEWEST_LIMIT = 25;
export const NEWEST_MAX = 50;

export interface NewestCustomer extends CustomerSearchResult {
  /** Has this person ordered? Null for a role that may not read orders. */
  ordered: boolean | null;
}

/**
 * The accounts of Admin -> Customers before anybody searches (founder 2026-12-25: a blank page with a search box). The same people
 * the visitors report counts as "New accounts": not deleted, no staff role, so "19 people signed up" opens a list of those 19.
 * `users_created_id_idx (created_at, id) where deleted_at is null` serves the order and the cursor.
 */
export function newestCustomersQuery(input: {
  cursor: string | null;
  limit: number;
  /** The viewer holds `orders:read`. */
  canReadOrders: boolean;
}): SQL {
  const at = input.cursor ? decodeCursor(input.cursor, 'timestamp') : null;
  const after = at ? sql`and (u.created_at, u.id) < (${at.k}::timestamptz, ${at.id}::uuid)` : sql``;
  const ordered = input.canReadOrders
    ? sql`exists (select 1 from order_groups og where og.user_id = u.id and ${isOrder('og')})`
    : sql`null::boolean`;
  return sql`
    with ${STAFF_USERS}
    select u.id, u.name, u.phone, u.email::text as email, u.status, u.created_at::text as k, ${ordered} as ordered
    from users u
    where u.deleted_at is null and not exists (select 1 from staff_users su where su.user_id = u.id) ${after}
    order by u.created_at desc, u.id desc
    limit ${input.limit + 1}`;
}

/**
 * Contact details are masked here for every role, as in the search: only the customer's own view unmasks. Each page read leaves one
 * audit row all the same (how many, never who): this list walks through every account, a search does not (review 2026-12-25).
 */
export async function newestCustomers(
  db: Tx,
  input: { viewerId: string; cursor: string | null; limit?: number; canReadOrders: boolean },
): Promise<{ items: NewestCustomer[]; nextCursor: string | null }> {
  const limit = pageSize(input.limit, NEWEST_LIMIT, NEWEST_MAX);
  const rows = rowsOf<{
    id: string;
    name: string | null;
    phone: string | null;
    email: string | null;
    status: string;
    k: string;
    ordered: boolean | null;
  }>(await db.execute(newestCustomersQuery({ ...input, limit })));
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  if (page.length > 0)
    await db.insert(auditLog).values({
      actorUserId: input.viewerId,
      actorRole: 'staff',
      action: 'customer.list_viewed',
      entity: 'user',
      after: { count: page.length, continued: input.cursor !== null },
    });
  return {
    items: page.map((r) => ({
      id: r.id,
      name: r.name,
      phoneMasked: maskPhone(r.phone),
      emailMasked: maskEmail(r.email),
      status: r.status,
      createdAt: new Date(r.k),
      ordered: r.ordered,
    })),
    nextCursor: rows.length > limit && last ? encodeCursor({ k: last.k, id: last.id }) : null,
  };
}

/** How many accounts were opened since `since`: the people of `newestCustomers`, counted on the same index. */
export async function countNewCustomers(db: Tx, since: Date): Promise<number> {
  const [r] = rowsOf<{ n: unknown }>(
    await db.execute(sql`
      with ${STAFF_USERS}
      select count(*)::int as n from users u
      where u.deleted_at is null and u.created_at >= ${since.toISOString()}::timestamptz
        and not exists (select 1 from staff_users su where su.user_id = u.id)`),
  );
  return num(r?.n ?? 0);
}

export interface CustomerViewSections {
  orders: boolean;
  serviceRequests: boolean;
  tickets: boolean;
  refunds: boolean;
  coins: boolean;
}

export interface CustomerView {
  profile: {
    id: string;
    name: string | null;
    phone: string | null;
    email: string | null;
    masked: boolean;
    phoneVerified: boolean;
    emailVerified: boolean;
    status: string;
    language: string;
    createdAt: Date;
  };
  orders: { code: string; status: string; totalPaise: number; at: Date }[] | null;
  serviceRequests: { code: string; status: string; at: Date }[] | null;
  tickets: { code: string; status: string; at: Date }[] | null;
  refunds: { id: string; amountPaise: number; status: string; at: Date }[] | null;
  coins: { balance: number; lifetimeEarned: number } | null;
  consents: { purpose: string; granted: boolean; at: Date }[];
}

/**
 * One customer for staff. `sections` says which lists the viewer's role may read (the API derives it from
 * `orders:read`, `service:read`, `tickets:read`, `refunds:read`, `coins:read`); an unreadable section is null.
 * With `canReadPii` the profile is unmasked and the view is audited (who looked, when) in the same transaction.
 */
export async function customerView(
  db: Tx,
  input: { customerId: string; viewerId: string; canReadPii: boolean; sections: CustomerViewSections },
): Promise<CustomerView> {
  return db.transaction(async (tx) => {
    const [u] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, input.customerId), isNull(users.deletedAt)));
    if (!u) throw new NotFoundError('Customer not found');
    const { sections } = input;
    const [orderRows, srRows, ticketRows, refundRows, coinRows, consentRows] = await Promise.all([
      sections.orders
        ? tx
            .select({
              code: orders.code,
              status: orders.status,
              totalPaise: orders.totalPaise,
              at: orders.placedAt,
            })
            .from(orders)
            .where(eq(orders.userId, u.id))
            .orderBy(desc(orders.placedAt), desc(orders.id))
            .limit(SECTION_LIMIT)
        : null,
      sections.serviceRequests
        ? tx
            .select({
              code: serviceRequests.code,
              status: serviceRequests.status,
              at: serviceRequests.createdAt,
            })
            .from(serviceRequests)
            .where(eq(serviceRequests.userId, u.id))
            .orderBy(desc(serviceRequests.createdAt), desc(serviceRequests.id))
            .limit(SECTION_LIMIT)
        : null,
      sections.tickets
        ? tx
            .select({
              code: supportTickets.code,
              status: supportTickets.status,
              at: supportTickets.createdAt,
            })
            .from(supportTickets)
            .where(eq(supportTickets.userId, u.id))
            .orderBy(desc(supportTickets.createdAt), desc(supportTickets.id))
            .limit(SECTION_LIMIT)
        : null,
      sections.refunds
        ? tx
            .select({
              id: refunds.id,
              amountPaise: refunds.amountPaise,
              status: refunds.status,
              at: refunds.createdAt,
            })
            .from(refunds)
            .innerJoin(orderGroups, eq(orderGroups.id, refunds.groupId))
            .where(eq(orderGroups.userId, u.id))
            .orderBy(desc(refunds.createdAt), desc(refunds.id))
            .limit(SECTION_LIMIT)
        : null,
      sections.coins
        ? tx
            .select({ balance: coinAccounts.balance, lifetimeEarned: coinAccounts.lifetimeEarned })
            .from(coinAccounts)
            .where(eq(coinAccounts.userId, u.id))
        : null,
      tx
        .selectDistinctOn([consents.purpose], {
          purpose: consents.purpose,
          granted: consents.granted,
          at: consents.createdAt,
        })
        .from(consents)
        .where(eq(consents.userId, u.id))
        .orderBy(consents.purpose, desc(consents.createdAt), desc(consents.id)),
    ]);
    if (input.canReadPii) {
      await tx.insert(auditLog).values({
        actorUserId: input.viewerId,
        actorRole: 'staff',
        action: 'customer.pii_viewed',
        entity: 'user',
        entityId: u.id,
      });
    }
    await recordServerEvent(tx, 'admin_customer_viewed', {
      userId: input.viewerId,
      props: { customerId: u.id, unmasked: input.canReadPii },
    });
    return {
      profile: {
        id: u.id,
        name: u.name,
        phone: input.canReadPii ? u.phone : maskPhone(u.phone),
        email: input.canReadPii ? u.email : maskEmail(u.email),
        masked: !input.canReadPii,
        phoneVerified: u.phoneVerifiedAt !== null,
        emailVerified: u.emailVerifiedAt !== null,
        status: u.status,
        language: u.language,
        createdAt: u.createdAt,
      },
      orders: orderRows,
      serviceRequests: srRows,
      tickets: ticketRows,
      refunds: refundRows,
      coins: coinRows ? (coinRows[0] ?? { balance: 0, lifetimeEarned: 0 }) : null,
      consents: consentRows,
    };
  });
}
