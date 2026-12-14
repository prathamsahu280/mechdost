import { tagBotUrl } from '@mechdost/shared/utm';
import { describe, expect, it } from 'vitest';
import { formatWhatsAppReply, pickWhatsAppButton } from '../src/assistant/whatsapp-format';
import { createWhatsAppTextSender } from '../src/notify/whatsapp';

/** Founder 2026-12-07: a page the reply points to comes as a tappable button (WhatsApp "cta_url", one per message). */
const O = 'https://mechdost.com';
const link = (
  over: Partial<{
    id: string;
    href: string;
    label: string;
    start: number | null;
    open: boolean;
    action: string | null;
  }>,
) => ({
  id: 'workshops',
  href: '/workshops',
  label: 'Find workshops',
  start: 10,
  open: false,
  action: null,
  ...over,
});
const answer = (links: ReturnType<typeof link>[]) => ({
  reply: 'To book, Find workshops and share your location.'.replace('Find workshops', 'Find workshops'),
  links,
  cards: [],
  faqLink: null,
});

describe('WhatsApp link button', () => {
  it('picks the page the person asked to open, with its "Open …" label', () => {
    const r = answer([
      link({ start: 10 }),
      link({
        id: 'roadside',
        href: '/roadside',
        label: 'Roadside help',
        start: null,
        open: true,
        action: 'Open Roadside help',
      }),
    ]);
    expect(pickWhatsAppButton(r, O)).toEqual({
      href: '/roadside',
      label: 'Open Roadside help',
      url: tagBotUrl(`${O}/roadside`, 'page'),
    });
  });

  it('else the first page named in the reply, labelled with its name', () => {
    expect(pickWhatsAppButton(answer([link({})]), O)).toEqual({
      href: '/workshops',
      label: 'Find workshops',
      url: tagBotUrl(`${O}/workshops`, 'page'),
    });
  });

  it('labels over 20 characters (WhatsApp limit) fall back to the page name, else no button', () => {
    const long = link({ open: true, action: 'Open Find workshops near you now', label: 'Find workshops' });
    expect(pickWhatsAppButton(answer([long]), O)?.label).toBe('Find workshops');
    const tooLong = link({ label: 'A page name that is far too long', action: null });
    expect(pickWhatsAppButton(answer([tooLong]), O)).toBeNull();
  });

  it('no button for paths outside the site', () => {
    expect(pickWhatsAppButton(answer([link({ href: '//evil.example' })]), O)).toBeNull();
  });

  it('the page given as a button is not repeated as an address in the text', () => {
    const r = {
      reply: 'To book, Find workshops and share your location.',
      links: [link({ start: 9 })],
      cards: [],
      faqLink: null,
    };
    expect(formatWhatsAppReply(r, O)).toContain(`Find workshops (${tagBotUrl(`${O}/workshops`, 'page')})`);
    const withButton = formatWhatsAppReply(r, O, '/workshops');
    expect(withButton).not.toContain(`${O}/workshops`);
    expect(withButton).toContain('Find workshops and share');
  });
});

describe('WhatsApp sender with a button', () => {
  const capture = () => {
    const sent: unknown[] = [];
    const fetchImpl = ((_u: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string));
      return Promise.resolve(
        new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }),
      );
    }) as unknown as typeof fetch;
    return {
      sent,
      send: createWhatsAppTextSender(
        { phoneNumberId: '1', accessToken: 't', apiVersion: 'v23.0' },
        { fetchImpl },
      ),
    };
  };

  it('sends an interactive cta_url message', async () => {
    const { sent, send } = capture();
    await send('+919876543210', 'Hello', { label: 'Find workshops', url: `${O}/workshops` });
    expect(sent[0]).toMatchObject({
      type: 'interactive',
      interactive: {
        type: 'cta_url',
        body: { text: 'Hello' },
        action: { name: 'cta_url', parameters: { display_text: 'Find workshops', url: `${O}/workshops` } },
      },
    });
  });

  it('plain text without a button, or when the text is over the 1,024-character button limit', async () => {
    const { sent, send } = capture();
    await send('+919876543210', 'Hello');
    await send('+919876543210', 'x'.repeat(1100), { label: 'Find workshops', url: `${O}/workshops` });
    expect(sent[0]).toMatchObject({ type: 'text' });
    expect(sent[1]).toMatchObject({ type: 'text' });
  });
});

describe('FAQ answers (founder 2026-12-07: "how do I book a workshop" came without a button)', () => {
  const faq = {
    reply: 'Tell us where your vehicle is and pick a verified workshop.',
    links: [],
    cards: [],
    faqLink: { href: '/workshops', label: 'Find workshops' },
  };
  it("the FAQ's own link becomes the button", () => {
    expect(pickWhatsAppButton(faq, O)).toEqual({
      href: '/workshops',
      label: 'Find workshops',
      url: tagBotUrl(`${O}/workshops`, 'faq'),
    });
  });
  it('and is not repeated as an address line', () => {
    expect(formatWhatsAppReply(faq, O, '/workshops')).not.toContain(`${O}/workshops`);
  });
});
