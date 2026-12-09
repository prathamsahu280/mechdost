import { describe, expect, it } from 'vitest';
import type { AssistantCard } from '@mechdost/shared/assistant';
import { assistantMaxTokens, runAssistant } from '../src/assistant/engine';
import { productListBody } from '../src/assistant/list-body';
import type { AssistantModel, ModelReply } from '../src/assistant/provider';
import type { AssistantData } from '../src/assistant/tools';
import { buildWhatsAppReply } from '../src/assistant/whatsapp-format';
import type { AiMeter } from '../src/ai-usage/meter';

/**
 * Founder 2026-12-09 20:57 IST, WhatsApp: "just tell me how i can get hp lubricants" was answered with a list whose body
 * was only "Matching products:". The model (Haiku 5.5, adaptive thinking on by default) spent its whole 400-token
 * ceiling before the first word of the answer (`stop_reason: max_tokens`, no text), and the cut-off rule sent the bare
 * heading. Two fixes: a ceiling that leaves room for thinking, and a real sentence whenever the text is lost.
 */
const meter: AiMeter = () => 1;
const usage = {
  input_tokens: 600,
  output_tokens: 400,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
};

/** Replies with one scripted max_tokens reply: only thinking (no text), or text cut in mid-sentence. */
const cutOff = (text: string): AssistantModel => ({
  model: 'claude-haiku-5-5',
  create: (): Promise<ModelReply> =>
    Promise.resolve({
      model: 'claude-haiku-5-5',
      stopReason: 'max_tokens',
      blocks: text
        ? [{ type: 'text', text }]
        : [{ type: 'other', raw: { type: 'thinking', thinking: '', signature: 'sig' } }],
      content: [],
      usage,
    }),
});
const noData = {} as AssistantData;
const input = { system: 's', messages: [], data: noData, ctx: {} as never };

describe('a reply cut off by the token ceiling', () => {
  it('thinking only, no text → "truncated" (the caller then builds the list sentence)', async () => {
    const r = await runAssistant(cutOff(''), meter, input);
    expect(r.outcome).toBe('truncated');
    expect(r.text).toBe('');
  });

  it('keeps the whole sentences of a cut-off text', async () => {
    const r = await runAssistant(cutOff('Here are our HP lubricants. Tap the butt'), meter, input);
    expect(r).toMatchObject({ outcome: 'answer', text: 'Here are our HP lubricants.' });
  });

  it('every reply style has room for adaptive thinking plus a two-sentence answer', () => {
    expect(assistantMaxTokens('en')).toBeGreaterThanOrEqual(1200);
    expect(assistantMaxTokens('hinglish')).toBeGreaterThanOrEqual(1500);
    expect(assistantMaxTokens('hi')).toBeGreaterThanOrEqual(2400);
  });
});

describe('the list sentence when the model gave no text', () => {
  it.each([
    [
      'en',
      { brand: 'hp', category: 'lubricants', count: 3 },
      'Here are the 3 HP lubricants we have — tap "View products" to see prices and order.',
    ],
    [
      'en',
      { brand: null, category: 'batteries', count: 4 },
      'Here are the 4 batteries we have — tap "View products" to see prices and order.',
    ],
    [
      'en',
      { brand: 'exide', category: null, count: 2 },
      'Here are the 2 Exide products we have — tap "View products" to see prices and order.',
    ],
    [
      'en',
      { brand: null, category: null, count: 2 },
      'Here are the products that match — tap "View products" to see prices and order.',
    ],
    [
      'hi',
      { brand: 'hp', category: 'lubricants', count: 3 },
      'हमारे पास ये 3 HP लुब्रिकेंट हैं — कीमत देखने और ऑर्डर करने के लिए "प्रोडक्ट देखें" दबाएँ।',
    ],
    [
      'hinglish',
      { brand: 'hp', category: 'lubricants', count: 3 },
      'Ye rahe hamare paas ke 3 HP lubricants — daam dekhne aur order karne ke liye "Products dekhein" dabayein.',
    ],
  ] as const)('%s %j', (style, facts, expected) => {
    expect(productListBody(style, facts)).toBe(expected);
  });
});

describe('the list message always carries a sentence (never just "Matching products:")', () => {
  const card = (slug: string): AssistantCard => ({
    kind: 'product',
    title: slug,
    subtitle: '₹499',
    href: `/shop/${slug}`,
  });
  it.each(['en', 'hi', 'hinglish'] as const)(
    'empty reply text in %s → a sentence, no heading-only body',
    (style) => {
      const out = buildWhatsAppReply(
        { reply: '', links: [], cards: [card('a'), card('b')], faqLink: null },
        style,
        'https://mechdost.com',
      );
      expect(out.kind).toBe('list');
      expect(out.body.length).toBeGreaterThan(30);
      expect(out.body).not.toMatch(/^[^\s]+( [^\s]+)?:$/u);
      expect(out.body).toMatch(
        style === 'hi' ? /दबाएँ/u : style === 'hinglish' ? /dabayein/u : /tap "View products"/u,
      );
    },
  );

  it('a heading-only reply ("Matching products:") is replaced the same way', () => {
    const out = buildWhatsAppReply(
      { reply: 'Matching products:', links: [], cards: [card('a'), card('b')], faqLink: null },
      'en',
      'https://mechdost.com',
    );
    expect(out.body).toBe('Here are the products that match — tap "View products" to see prices and order.');
  });
});
