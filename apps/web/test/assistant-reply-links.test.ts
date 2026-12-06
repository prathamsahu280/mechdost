import { describe, expect, it } from 'vitest';
import {
  isSitePath,
  parsePageLinks,
  replyActions,
  segmentReply,
  type ReplyPageLink,
} from '../src/assistant/reply-links';
import { parseAnswer } from '../src/assistant/transport';

/** Page links in assistant answers (spec 18, founder 2026-12-06): the browser keeps only safe site links. */
const link = (over: Partial<ReplyPageLink> = {}): ReplyPageLink => ({
  id: 'workshops',
  href: '/workshops',
  label: 'Find workshops',
  start: 19,
  open: false,
  action: null,
  ...over,
});
const TEXT = 'To book, go to the Find workshops page and share your location.';

describe('assistant page links', () => {
  it('links the page name in place, never showing a path', () => {
    const segs = segmentReply(TEXT, [link()]);
    expect(segs).toEqual([
      { kind: 'text', text: 'To book, go to the ' },
      { kind: 'link', link: link() },
      { kind: 'text', text: ' page and share your location.' },
    ]);
    expect(segs.map((s) => (s.kind === 'text' ? s.text : s.link.label)).join('')).toBe(TEXT);
  });

  it('keeps the /hi prefix the API gave for the Hindi site', () => {
    const [parsed] = parsePageLinks([
      {
        id: 'workshops',
        href: '/hi/workshops',
        label: 'वर्कशॉप खोजें',
        start: 0,
        open: true,
        action: 'वर्कशॉप खोजें खोलें',
      },
    ]);
    expect(parsed).toMatchObject({ href: '/hi/workshops', open: true, action: 'वर्कशॉप खोजें खोलें' });
  });

  it('rejects javascript:, external and protocol-relative links, and odd ids', () => {
    const bad = parsePageLinks([
      { id: 'x', href: 'javascript:alert(1)', label: 'x', start: 0, open: true, action: 'Open x' },
      { id: 'x', href: 'https://evil.example/workshops', label: 'x', start: 0, open: false },
      { id: 'x', href: '//evil.example', label: 'x', start: 0, open: false },
      { id: 'x', href: '/\\evil.example', label: 'x', start: 0, open: false },
      { id: 'X Y', href: '/workshops', label: 'x', start: 0, open: false },
      { id: 'workshops', href: '/workshops', label: '', start: 0, open: false },
      'nonsense',
    ]);
    expect(bad).toEqual([]);
    for (const href of ['javascript:x', 'https://a.b', '//a.b', 'workshops', '/a b'])
      expect(isSitePath(href), href).toBe(false);
    expect(isSitePath('/hi/account/orders')).toBe(true);
  });

  it('a link whose name is not at `start` stays out of the text and shows as a chip instead', () => {
    const wrong = link({ start: 3 });
    expect(segmentReply(TEXT, [wrong])).toEqual([{ kind: 'text', text: TEXT }]);
    expect(replyActions(TEXT, [wrong]).extra).toEqual([wrong]);
  });

  it('an unknown path in the text stays plain text (the API never linked it)', () => {
    const text = 'See /not-a-page for more.';
    expect(segmentReply(text, [])).toEqual([{ kind: 'text', text }]);
  });

  it('"take me there": one Open button per page, only when the API marked it and named the action', () => {
    const open = link({ open: true, action: 'Open Find workshops' });
    expect(replyActions(TEXT, [open, { ...open }]).opens).toHaveLength(1);
    // No button without its words.
    expect(replyActions(TEXT, parsePageLinks([{ ...open, action: null }])).opens).toEqual([]);
  });

  it('parseAnswer carries the links and drops unsafe ones (links, cards)', () => {
    const parsed = parseAnswer({
      reply: TEXT,
      kind: 'answer',
      links: [link(), { ...link(), href: 'https://evil.example' }],
    });
    expect(parsed?.links).toEqual([link()]);
    const cards = parseAnswer({
      reply: 'x',
      cards: [{ kind: 'product', title: 'A', subtitle: null, href: '//evil.example' }],
    })?.cards;
    expect(cards).toEqual([]);
  });
});
