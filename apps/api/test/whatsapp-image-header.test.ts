/**
 * The picture welcomes send an IMAGE header at send time (founder 2026-12-17): the picture goes by https link, the language picks
 * the file, the body gets the first name, a static button needs no component. Every template without an image is sent exactly
 * as before (no header component). A bad or missing picture choice is refused for good, never sent half-built.
 */
import { describe, expect, it, vi } from 'vitest';
import type { OutboxRow } from '@mechdost/db/repo';
import { createWhatsAppAdapter } from '../src/notify/whatsapp';

const CFG = { phoneNumberId: '123456789012345', accessToken: 'EAAG-test-token-123456', apiVersion: 'v23.0' };
const row = (over: Partial<OutboxRow>): OutboxRow => ({
  id: '0192f3a4-5b6c-7d8e-9f01-23456789abcd',
  channel: 'whatsapp',
  recipientUserId: null,
  recipient: '+919876543210',
  templateKey: 'account.welcome_photo',
  locale: 'en',
  payload: { name: 'Ravi', image: 'key' },
  attempts: 1,
  claimToken: '0192f3a4-5b6c-7d8e-9f01-000000000001',
  ...over,
});
function fake() {
  const bodies: {
    template: { name: string; language: { code: string }; components: Record<string, unknown>[] };
  }[] = [];
  const fetchImpl = ((_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(init.body as string) as (typeof bodies)[number]);
    return Promise.resolve(
      new Response(JSON.stringify({ messages: [{ id: 'wamid.IMG' }] }), { status: 200 }),
    );
  }) as unknown as typeof fetch;
  return { bodies, adapter: createWhatsAppAdapter(CFG, { fetchImpl }) };
}

describe('image header at send time', () => {
  it("the customer welcome: key picture in the reader's language, name in the body, no button component", async () => {
    const m = fake();
    await m.adapter.send(row({ locale: 'hi' }));
    expect(m.bodies[0]?.template.name).toBe('account_welcome_photo');
    expect(m.bodies[0]?.template.language.code).toBe('hi');
    expect(m.bodies[0]?.template.components).toEqual([
      {
        type: 'header',
        parameters: [{ type: 'image', image: { link: 'https://mechdost.com/wa/welcome/key-hi.png' } }],
      },
      { type: 'body', parameters: [{ type: 'text', text: 'Ravi' }] },
    ]);
  });

  it('the mechanic welcome sends the garage or the parts picture the payload names', async () => {
    const m = fake();
    await m.adapter.send(
      row({ templateKey: 'account.mechanic_welcome', payload: { name: 'Asha', image: 'parts' } }),
    );
    await m.adapter.send(
      row({
        templateKey: 'account.mechanic_welcome',
        payload: { name: 'Asha', image: 'garage' },
        locale: 'hi',
      }),
    );
    expect(JSON.stringify(m.bodies[0]?.template.components[0])).toContain(
      'https://mechdost.com/wa/welcome/parts-en.png',
    );
    expect(JSON.stringify(m.bodies[1]?.template.components[0])).toContain(
      'https://mechdost.com/wa/welcome/garage-hi.png',
    );
  });

  it('refuses a missing or unknown picture for good, and sends nothing', async () => {
    const m = fake();
    await expect(m.adapter.send(row({ payload: { name: 'Ravi' } }))).rejects.toMatchObject({
      failure: 'permanent',
      code: 'bad_image',
    });
    await expect(
      m.adapter.send(row({ payload: { name: 'Ravi', image: 'https://evil.example/x.png' } })),
    ).rejects.toMatchObject({
      failure: 'permanent',
      code: 'bad_image',
    });
    expect(m.bodies).toHaveLength(0);
  });

  it('refuses the launch offer from the day after its last day on, India time (2026-12-25)', async () => {
    const m = fake();
    const offer = row({ templateKey: 'offer.launch', payload: {} });
    vi.useFakeTimers({ now: new Date('2027-01-05T23:59:59+05:30'), toFake: ['Date'] });
    try {
      await m.adapter.send(offer);
      expect(m.bodies).toHaveLength(1);
      vi.setSystemTime(new Date('2027-01-06T00:00:00+05:30'));
      await expect(m.adapter.send(offer)).rejects.toMatchObject({
        failure: 'permanent',
        code: 'template_over',
      });
      expect(m.bodies).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a campaign goes out with its own picture and no other, and only in a language it exists in (2026-12-25)', async () => {
    const m = fake();
    vi.useFakeTimers({ now: new Date('2026-12-26T12:00:00+05:30'), toFake: ['Date'] });
    try {
      const refused = (over: Parameters<typeof row>[0], code: string) =>
        expect(m.adapter.send(row(over))).rejects.toMatchObject({ failure: 'permanent', code });
      await refused({ templateKey: 'offer.launch', payload: { image: 'key' } }, 'bad_image');
      await refused({ templateKey: 'offer.launch', payload: { image: 'offers/launch-parts' } }, 'bad_image');
      await refused({ templateKey: 'offer.launch_parts', payload: {}, locale: 'en' }, 'template_language');
      expect(m.bodies).toHaveLength(0);
      await m.adapter.send(row({ templateKey: 'offer.launch', payload: {}, locale: 'en' }));
      await m.adapter.send(
        row({ templateKey: 'offer.launch', payload: { image: 'offers/launch' }, locale: 'hi' }),
      );
      await m.adapter.send(row({ templateKey: 'offer.launch_parts', payload: {}, locale: 'hi' }));
      expect(m.bodies.map((b) => JSON.stringify(b.template.components[0]))).toEqual([
        expect.stringContaining('"https://mechdost.com/wa/offers/launch-en.png"'),
        expect.stringContaining('"https://mechdost.com/wa/offers/launch-hi.png"'),
        expect.stringContaining('"https://mechdost.com/wa/offers/launch-parts-hi.png"'),
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a template without an image is sent exactly as before: no header component', async () => {
    const m = fake();
    await m.adapter.send(
      row({
        templateKey: 'order.out_for_delivery',
        payload: { orderCode: 'MD-RPR-2026-7K3QWX', image: 'key' },
      }),
    );
    expect(m.bodies[0]?.template.components.map((c) => c.type)).toEqual(['body', 'button']);
  });
});
