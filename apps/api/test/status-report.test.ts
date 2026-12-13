/** Periodic status report (founder 2026-12-13): slots, dedupe, DB-down wording, WhatsApp waiting for approval. */
import { describe, expect, it } from 'vitest';
import { createStatusReport, dueSlot, type StatusCounts } from '../src/ops/status-report';
import { createStatusProbes, statusProbeTargets } from '../src/ops/status-probes';
import { whatsAppParamProblem } from '@mechdost/shared/whatsapp';
import type { OpsSendInput } from '../src/ops/sender';

// IST = UTC + 5:30. 04:40Z = 10:10 IST, 16:40Z = 22:10 IST, 18:00Z = 23:30 IST, 00:10Z = 05:40 IST.
const at = (iso: string) => new Date(iso);

describe('dueSlot', () => {
  it('sends every 2 hours from 08:00 to 22:00 IST and never at night', () => {
    const hoursDue = [];
    for (let h = 0; h < 24; h++) {
      const d = new Date(Date.UTC(2026, 11, 13, 0, 0) + (h * 60 - 330) * 60_000 + 5 * 60_000); // IST hour h, 5 min past
      if (dueSlot(d, 2, true)?.whatsapp) hoursDue.push(h);
    }
    expect(hoursDue).toEqual([8, 10, 12, 14, 16, 18, 20, 22]);
  });
  it('is not due late in the hour, and the daily email is always at 22:00', () => {
    expect(dueSlot(at('2026-12-13T04:50:00Z'), 2, true)).toBeNull(); // 10:20 IST: past the grace
    const s = dueSlot(at('2026-12-13T16:35:00Z'), 5, true); // 22:05 IST, hours=5 does not hit 22 for WhatsApp
    expect(s?.email).toBe(true);
    expect(s?.whatsapp).toBe(false);
    expect(s?.label).toBe('22:00');
  });
});

function setup(over: { counts?: () => Promise<StatusCounts>; approved?: boolean | null } = {}) {
  let now = at('2026-12-13T04:40:00Z'); // 10:10 IST
  const sent: OpsSendInput[] = [];
  const counts: StatusCounts = { visitors: 120, signups: 4, orders: 3, roadside: 1, applications: 0 };
  const r = createStatusReport({
    sender: {
      send: (i) => {
        sent.push(i);
        return Promise.resolve({ whatsapp: 'sent', email: 'sent' });
      },
    },
    recipients: () => Promise.resolve({ whatsapp: ['+919999900000'], emails: [], whatsappLocale: 'en' }),
    readSettings: () => Promise.resolve({ enabled: true, hours: 2 }),
    readCounts: over.counts ?? (() => Promise.resolve(counts)),
    templateApproved: () => Promise.resolve(over.approved === undefined ? true : over.approved),
    probes: () =>
      Promise.resolve([
        { name: 'web' as const, ok: true, ms: 120 },
        { name: 'catalogue' as const, ok: true, ms: 310 },
      ]),
    now: () => now,
    dbDeadlineMs: 50,
  });
  return {
    r,
    sent,
    setNow: (iso: string) => {
      now = at(iso);
    },
  };
}

describe('status report', () => {
  it('sends one report per slot with numbers and the website status, and every WhatsApp variable is valid', async () => {
    const s = setup();
    expect(await s.r.tick()).toBe('sent');
    expect(await s.r.tick()).toBe('none'); // same slot again: deduplicated
    expect(s.sent).toHaveLength(1);
    const m = s.sent[0]?.message('en') as Record<string, string>;
    expect(s.sent[0]).toMatchObject({ template: 'report', channels: { whatsapp: true, email: false } });
    expect(m).toMatchObject({ when: '10:00', visitorsLast: '120', signupsLast: '4', ordersToday: '3' });
    expect(m.site).toBe('all checks OK, slowest 310 ms');
    for (const l of ['en', 'hi'] as const)
      for (const v of Object.values(s.sent[0]?.message(l) as Record<string, string>))
        expect(whatsAppParamProblem(v), v).toBeNull();
    s.setNow('2026-12-13T06:40:00Z'); // 12:10 IST: next slot
    expect(await s.r.tick()).toBe('sent');
  });

  it('says the database is not answering instead of staying silent, still sends', async () => {
    const s = setup({ counts: () => new Promise(() => undefined) });
    expect(await s.r.tick()).toBe('sent');
    const m = s.sent[0]?.message('en') as Record<string, string>;
    expect(m.site).toContain('database');
    expect(m.visitorsLast).toBe('-');
  });

  it('waits for Meta approval: no WhatsApp, and at 22:00 only the email goes', async () => {
    const s = setup({ approved: false });
    expect(await s.r.tick()).toBe('none'); // 10:10 slot has nothing to send
    expect(s.sent).toHaveLength(0);
    s.setNow('2026-12-13T16:40:00Z'); // 22:10 IST
    expect(await s.r.tick()).toBe('sent');
    expect(s.sent[0]?.channels).toEqual({ whatsapp: false, email: true });
  });

  it('is silent at night', async () => {
    const s = setup();
    s.setNow('2026-12-13T21:00:00Z'); // 02:30 IST
    expect(await s.r.tick()).toBe('none');
  });
});

describe('status probes', () => {
  it('times the public website and the database-backed API routes, and marks a failing one', async () => {
    const targets = statusProbeTargets('https://mechdost.com/', 'https://api.mechdost.com');
    expect(targets.map((t) => t.url)).toEqual([
      'https://mechdost.com/',
      'https://api.mechdost.com/ready',
      'https://api.mechdost.com/v1/catalogue/products?limit=1',
      'https://api.mechdost.com/v1/geo/pincode/492001',
    ]);
    const fake = ((url: string) =>
      url.includes('pincode')
        ? Promise.reject(new Error('x'))
        : Promise.resolve(new Response('{}'))) as unknown as typeof fetch;
    const out = await createStatusProbes(targets, fake)();
    expect(out.filter((p) => !p.ok).map((p) => p.name)).toEqual(['pincode']);
  });
});
