import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectIntent } from '../src/assistant/intents';
import { createApiTransport, parseAnswer, staticTransport } from '../src/assistant/transport';

describe('API transport (spec 18, founder 2026-12-01)', () => {
  const reply = (status: number, body: unknown) =>
    vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads a free FAQ answer with its link, and sends the page language', async () => {
    const fetchMock = reply(200, {
      reply: 'COD is for eligible customers.',
      kind: 'faq',
      style: 'hinglish',
      handoff: false,
      tools: [],
      cards: [],
      link: { href: '/policies/delivery', label: 'Delivery' },
      id: '0190-faq',
      model: 'faq',
    });
    vi.stubGlobal('fetch', fetchMock);
    const r = await createApiTransport('https://api.test/', 'hi').reply([
      { role: 'user', text: 'cod milega kya' },
    ]);
    expect(r).toMatchObject({
      source: 'faq',
      style: 'hinglish',
      link: { href: '/policies/delivery' },
      id: '0190-faq',
    });
    const init = fetchMock.mock.calls[0]?.[1];
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '{}')).toMatchObject({ locale: 'hi' });
    // No signed-in hint cookie: no Authorization header, Firebase is never loaded.
    expect(JSON.stringify(init?.headers)).not.toContain('Authorization');
  });

  it('keeps only site links from the API (never an outside URL)', () => {
    const parsed = parseAnswer({
      reply: 'Here',
      kind: 'answer',
      cards: [
        { kind: 'product', title: 'A', subtitle: null, href: '/shop/a' },
        { kind: 'product', title: 'B', subtitle: null, href: 'https://evil.test' },
      ],
      link: { href: 'javascript:alert(1)', label: 'x' },
    });
    expect(parsed?.cards?.map((c) => c.href)).toEqual(['/shop/a']);
    expect(parsed?.link).toBeNull();
  });

  it('capped and hand-off answers come through as they are', async () => {
    vi.stubGlobal(
      'fetch',
      reply(200, { reply: 'Contact support on WhatsApp', kind: 'capped', handoff: true }),
    );
    const r = await createApiTransport('https://api.test', 'en').reply([{ role: 'user', text: 'price?' }]);
    expect(r).toMatchObject({ source: 'capped', handoff: true });
  });

  it('503 switches the API off for the visit (built-in answers); other failures offer Try again', async () => {
    const off = reply(503, { error: { code: 'ASSISTANT_DISABLED' } });
    vi.stubGlobal('fetch', off);
    const t = createApiTransport('https://api.test', 'en');
    expect(await t.reply([{ role: 'user', text: 'bulk price' }])).toMatchObject({
      source: 'static',
      intent: 'bulk',
    });
    await t.reply([{ role: 'user', text: 'again' }]);
    expect(off).toHaveBeenCalledTimes(1);

    vi.stubGlobal('fetch', reply(500, {}));
    const failed = await createApiTransport('https://api.test', 'en').reply([
      { role: 'user', text: 'hello' },
    ]);
    expect(failed).toMatchObject({ source: 'static', failed: true });
  });
});

describe('assistant intents', () => {
  it.each([
    ['I need 50 batteries, bulk price please', 'bulk'],
    ['wholesale tyres for my fleet', 'bulk'],
    ['where is my order?', 'track'],
    ['I want a refund', 'track'],
    ['book a service for my Activa', 'workshop'],
    ['need a mechanic near Telibandha', 'workshop'],
    ['price of Exide battery', 'shop'],
    ['I want to sell spare parts on MechDost', 'partner'],
    ['can I talk to someone', 'contact'],
    ['मुझे बल्क में टायर चाहिए', 'bulk'],
    ['बाइक की सर्विस करानी है', 'workshop'],
    ['बैटरी का दाम क्या है', 'shop'],
    ['hello', 'fallback'],
  ])('"%s" → %s', (message, intent) => {
    expect(detectIntent(message)).toBe(intent);
  });

  it('answers the latest user message', async () => {
    const reply = await staticTransport.reply([
      { role: 'user', text: 'tyres' },
      { role: 'assistant', text: '…' },
      { role: 'user', text: 'actually I want to become a partner' },
    ]);
    expect(reply.intent).toBe('partner');
  });
});
