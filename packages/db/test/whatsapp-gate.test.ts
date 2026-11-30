/**
 * One gate for every WhatsApp send (spec 10; Q-NT-4 follow-up, 2026-12-01: every template was switched on, so a send
 * that skipped a check could reach a person who turned WhatsApp off, or in a language Meta has not approved).
 * `queueWhatsApp` queues only when the recipient's language has an enabled template that Meta approved (once synced)
 * and, for a person with an account, their WhatsApp updates switch is on. A phone with no account (a rider invite) gets
 * the approval gate only; a reply on a support ticket the person raised on WhatsApp is not an "update" and skips the
 * switch. The source guard proves no other file enqueues a WhatsApp row directly.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import {
  queueQuoteWhatsApp,
  queueRsaWhatsApp,
  queueWhatsApp,
  saveWhatsAppTemplateStatuses,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;

async function person(opts: { language?: 'en' | 'hi'; optedOut?: boolean } = {}) {
  n += 1;
  const phone = `+9197100${String(10_000 + n)}`;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `fb-wa-${randomUUID()}`,
      phone,
      phoneVerifiedAt: new Date(),
      language: opts.language ?? 'en',
    })
    .returning();
  if (opts.optedOut)
    await db
      .insert(s.notificationPreferences)
      .values({ userId: u!.id, channel: 'whatsapp', category: 'transactional', enabled: false });
  return { userId: u!.id, phone };
}

async function enable(key: string, locale: 'en' | 'hi' = 'en') {
  await db
    .insert(s.notificationTemplates)
    .values({ key, channel: 'whatsapp', locale, body: 'x {{1}}', enabled: true })
    .onConflictDoNothing();
}

const queued = (key: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(and(eq(s.notificationOutbox.channel, 'whatsapp'), eq(s.notificationOutbox.templateKey, key)));

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  for (const key of ['quote.message', 'rsa.accepted', 'ticket.replied']) await enable(key);
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await db.execute(sql`delete from notification_outbox`);
  await db.execute(sql`delete from settings where key = 'notifications.whatsapp_template_status'`);
});

const send = (
  to: Parameters<typeof queueWhatsApp>[1]['to'],
  key: 'quote.message' | 'ticket.replied' = 'quote.message',
) =>
  queueWhatsApp(t(), {
    event: key,
    dedupeKey: `${key}:${randomUUID()}:whatsapp`,
    to,
    payload: { quoteCode: 'Q-1' },
  });

describe('queueWhatsApp (the one gate)', () => {
  it('queues for a person who reads an enabled language with WhatsApp on', async () => {
    const p = await person();
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(true);
    const [row] = await queued('quote.message');
    expect(row).toMatchObject({ recipientUserId: p.userId, recipient: p.phone, locale: 'en' });
  });

  it('skips a language with no enabled template', async () => {
    const p = await person({ language: 'hi' });
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'hi' })).toBe(false);
    expect(await queued('quote.message')).toHaveLength(0);
  });

  it('skips a language Meta has not approved once statuses are synced', async () => {
    await saveWhatsAppTemplateStatuses(t(), { 'quote.message': { en: 'pending', hi: 'approved' } });
    const p = await person();
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(false);
  });

  it('skips a person who turned WhatsApp updates off', async () => {
    const p = await person({ optedOut: true });
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(false);
  });

  it('a phone with no account: approval gate only', async () => {
    expect(await send({ userId: null, phone: '+919710099999', locale: 'en' })).toBe(true);
    expect(await send({ userId: null, phone: '+919710099999', locale: 'hi' })).toBe(false);
  });

  it('a reply on a ticket raised on WhatsApp reaches an opted-out person, still only in an approved language', async () => {
    const p = await person({ optedOut: true });
    const to = { userId: p.userId, phone: p.phone, locale: 'en' as const, supportThread: true as const };
    expect(await send(to, 'ticket.replied')).toBe(true);
    expect(await send({ ...to, locale: 'hi' }, 'ticket.replied')).toBe(false);
  });

  it('one message per dedupe key', async () => {
    const p = await person();
    const input = {
      event: 'quote.message' as const,
      dedupeKey: 'quote.message:same:whatsapp',
      to: { userId: p.userId, phone: p.phone, locale: 'en' as const },
      payload: { quoteCode: 'Q-1' },
    };
    expect(await queueWhatsApp(t(), input)).toBe(true);
    expect(await queueWhatsApp(t(), input)).toBe(false);
  });
});

describe('quote and roadside messages go through the gate', () => {
  it('quote message: none for an opted-out or Hindi (not enabled) customer', async () => {
    const off = await person({ optedOut: true });
    const hi = await person({ language: 'hi' });
    const on = await person();
    for (const p of [off, hi, on])
      await queueQuoteWhatsApp(t(), {
        userId: p.userId,
        quoteCode: 'Q-9',
        event: 'quote.message',
        dedupe: p.userId,
      });
    const rows = await queued('quote.message');
    expect(rows.map((r) => r.recipientUserId)).toEqual([on.userId]);
  });

  it('roadside accepted: none for an opted-out or Hindi (not enabled) customer', async () => {
    const off = await person({ optedOut: true });
    const hi = await person({ language: 'hi' });
    const on = await person();
    for (const p of [off, hi, on])
      await queueRsaWhatsApp(t(), {
        event: 'rsa.accepted',
        requestId: randomUUID(),
        userId: p.userId,
        code: 'RSA-1',
        version: 1,
      });
    const rows = await queued('rsa.accepted');
    expect(rows.map((r) => r.recipientUserId)).toEqual([on.userId]);
  });
});

describe('source guard: no WhatsApp row is queued around the gate', () => {
  const SRC = fileURLToPath(new URL('../src', import.meta.url));
  const HELPER = join(SRC, 'repo', 'whatsapp-send.ts');
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
    });
  /** The argument text of every `enqueueNotification(` call (balanced parentheses). */
  const calls = (src: string): string[] => {
    const out: string[] = [];
    let i = src.indexOf('enqueueNotification(');
    while (i !== -1) {
      let depth = 0;
      let j = i + 'enqueueNotification'.length;
      for (; j < src.length; j += 1) {
        if (src[j] === '(') depth += 1;
        else if (src[j] === ')') {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      out.push(src.slice(i, j + 1));
      i = src.indexOf('enqueueNotification(', j);
    }
    return out;
  };

  it('every enqueue outside the helper names a literal channel that is not WhatsApp', () => {
    const offenders: string[] = [];
    for (const file of files(SRC)) {
      if (file === HELPER) continue;
      const src = readFileSync(file, 'utf8');
      for (const call of calls(src)) {
        if (call.startsWith('enqueueNotification(db: Tx')) continue; // the definition
        const channel = /channel:\s*'([a-z]+)'/.exec(call)?.[1];
        if (channel === undefined || channel === 'whatsapp') offenders.push(`${file}: ${call.slice(0, 160)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('only notify.ts inserts outbox rows', () => {
    const offenders = files(SRC).filter(
      (f) =>
        !f.endsWith(join('repo', 'notify.ts')) &&
        readFileSync(f, 'utf8').includes('insert(notificationOutbox)'),
    );
    expect(offenders).toEqual([]);
  });
});
