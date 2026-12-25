/**
 * Admin → Analytics → WhatsApp (founder 2026-12-25): the rules the report, the API and the screen share. Who sees a number in full,
 * how a masked one looks, and where each incoming message is counted.
 */
import { describe, expect, it } from 'vitest';
import { WhatsappPeopleDto, WhatsappPeopleQuerySchema, WhatsappQuerySchema } from '../src/admin-whatsapp-api';
import { CLIENT_EVENT_SCHEMAS } from '../src/analytics';
import { WA_AI_OUTCOMES } from '../src/whatsapp-autoreply';
import { maskPhone } from '../src/contact-mask';
import { WA_RESULTS, waResultOf } from '../src/whatsapp-report';
import { ROLE_KEYS, ROLES } from '../src/rbac';

describe('who sees a full number', () => {
  it('only the owners: super_admin alone holds customers:read_pii (founder ruling 2026-12-25)', () => {
    const holders = ROLE_KEYS.filter((k) =>
      (ROLES[k].permissions as readonly string[]).includes('customers:read_pii'),
    );
    expect(holders).toEqual(['super_admin']);
  });
});

describe('waResultOf', () => {
  const plain = { job: true, stop: false, ticket: false };
  it('has a place for every outcome the reply job can store, and only known places', () => {
    for (const outcome of WA_AI_OUTCOMES)
      expect(WA_RESULTS, outcome).toContain(waResultOf({ ...plain, outcome }));
  });
  it('tells the answers of the assistant, the ready-made ones and the photo replies apart', () => {
    expect(waResultOf({ ...plain, outcome: 'answer' })).toBe('answered');
    expect(waResultOf({ ...plain, outcome: 'faq' })).toBe('faq');
    expect(waResultOf({ ...plain, outcome: 'media_prompt' })).toBe('photo');
    expect(waResultOf({ ...plain, outcome: 'photo_not_part' })).toBe('photo');
  });
  it('a hand-over, the "agent" message and the reached limit all go to a person', () => {
    for (const outcome of ['handoff', 'handoff_ack', 'capped'] as const)
      expect(waResultOf({ ...plain, outcome })).toBe('person');
    expect(waResultOf({ job: false, stop: false, ticket: true, outcome: null })).toBe('person');
  });
  it('a STOP stored as an answer is not an answer of the assistant', () => {
    expect(waResultOf({ ...plain, stop: true, outcome: 'answer' })).toBe('updates');
  });
  it('a failure stays a failure when the message then went to support; a skipped one went to a person', () => {
    expect(waResultOf({ ...plain, ticket: true, outcome: 'error' })).toBe('failed');
    expect(waResultOf({ ...plain, ticket: true, outcome: 'send_failed' })).toBe('failed');
    expect(waResultOf({ ...plain, ticket: true, outcome: 'rate_limited' })).toBe('person');
    expect(waResultOf({ ...plain, outcome: 'rate_limited' })).toBe('none');
  });
  it('no outcome yet is waiting; a code from a later version is counted as not answered, never lost', () => {
    expect(waResultOf({ ...plain, outcome: null })).toBe('waiting');
    expect(waResultOf({ ...plain, outcome: 'something_new' })).toBe('none');
  });
});

describe('the answers', () => {
  const row = {
    id: '0193f3a0-0000-7000-8000-000000000001',
    account: true,
    staff: false,
    sent: 1,
    failed: 0,
    received: 0,
    answered: 0,
    firstAt: '2026-12-25T06:00:00.000Z',
    lastAt: '2026-12-25T06:00:00.000Z',
    last: { by: 'us', template: 'order.confirmed' },
  };
  it('a masked page carries what every masked admin screen shows, the last four digits, and no more: no number, no name', () => {
    const page = (phone: string, name: string | null, access = 'masked') =>
      WhatsappPeopleDto.safeParse({ access, items: [{ ...row, phone, name }], nextCursor: null }).success;
    expect(maskPhone('+919876543221')).toBe('••••••3221');
    for (const phone of ['+919876543221', '+14155550123', '+12345678', '12'])
      expect(page(String(maskPhone(phone)), null), phone).toBe(true);
    for (const phone of ['+919876543221', '9876543221', '98••••••21', '•••••43221', '••••••32 21'])
      expect(page(phone, null), phone).toBe(false);
    expect(page('••••••3221', 'Asha')).toBe(false);
    expect(page('+919876543221', 'Asha', 'full')).toBe(true);
  });
  it('a list that is switched off carries nobody', () => {
    expect(WhatsappPeopleDto.safeParse({ access: 'off', items: [], nextCursor: null }).success).toBe(true);
    expect(
      WhatsappPeopleDto.safeParse({
        access: 'off',
        items: [{ ...row, phone: '••••••3221', name: null }],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });
  it('the questions are strict: known filters, small pages, no other parameter', () => {
    expect(WhatsappPeopleQuerySchema.parse({})).toMatchObject({ filter: 'all', limit: 25 });
    for (const bad of [{ filter: 'staff' }, { limit: '101' }, { limit: '0' }, { phone: '+919876543221' }])
      expect(WhatsappPeopleQuerySchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(WhatsappQuerySchema.safeParse({ city: 'RPR' }).success).toBe(false);
  });
});

describe('the tab event', () => {
  it('knows the WhatsApp tab and carries nothing but the tab', () => {
    const tab = CLIENT_EVENT_SCHEMAS.admin_analytics_tab;
    expect(tab.safeParse({ tab: 'whatsapp' }).success).toBe(true);
    expect(tab.safeParse({ tab: 'whatsapp', phone: '+919876543221' }).success).toBe(false);
  });
});
