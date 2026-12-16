import { describe, expect, it } from 'vitest';
import { guessPartKind } from '../src/assistant/part-kind';
import {
  admitsMiss,
  claimsPart,
  flatDenial,
  guardUnmatchedReply,
  isSecondMiss,
  nearMatches,
  nearQueries,
  specSearchContext,
  sameAsk,
  taggedWebsiteUrl,
  unmatchedContext,
  unmatchedFallback,
  websiteLink,
} from '../src/assistant/unmatched';
import type { AssistantData, ProductHit, ToolContext } from '../src/assistant/tools';

/** The words the guard lets out (the mode it worked in is tested separately). */
const guardText = (...a: Parameters<typeof guardUnmatchedReply>) => guardUnmatchedReply(...a).text;

const hit = (slug: string, name = 'Deep groove bearing 6204'): ProductHit => ({
  name,
  brand: 'SKF',
  category: 'Bearings',
  priceRupees: 190,
  mrpRupees: 230,
  orderableNow: true,
  fitsVehicleTypes: ['2W'],
  spec: null,
  slug,
});
const ctx: ToolContext = { userId: null, locale: 'en', pincode: null, path: (h) => h };
/** A catalogue where only these queries find anything. */
const store = (answers: Record<string, ProductHit[]>) => {
  const asked: string[] = [];
  const data = {
    searchProducts: ({ query }: { query: string }) => {
      asked.push(query);
      return Promise.resolve(answers[query] ?? []);
    },
  } as unknown as AssistantData;
  return { data, asked };
};

describe('the honesty check on the words of a missed part', () => {
  it.each([
    "We don't have that part.",
    'Sorry, it is not in our catalogue.',
    'That is out of stock.',
    'Not available right now.',
    'Hamare paas nahi hai.',
    'यह नहीं है।',
    'उपलब्ध नहीं है',
  ])('"%s" is a flat denial', (t) => {
    expect(flatDenial(t)).toBe(true);
  });
  it.each([
    'Yes, we have it in stock.',
    'We can get it for you in two days.',
    'Exide batteries are in the shop.',
    'The Mileage ML38B20L is available to order.',
    'We will call you back with the price.',
    "It's available at the shop.",
    'Hamare paas hai, mil jayega.',
    'हमारे पास है, मिल जाएगा।',
  ])('"%s" claims we have the part', (t) => {
    expect(claimsPart(t)).toBe(true);
  });
  it.each([
    [
      'en',
      "I couldn't find that exact one yet. We don't have 6203 in our catalogue. Which vehicle is it for?",
      /couldn't find|could not find/giu,
    ],
    [
      'hinglish',
      'Ye exact wala abhi mujhe nahi mila. Hamare paas nahi hai. Kaunsi gaadi ke liye chahiye?',
      /nahi mila/giu,
    ],
    ['hi', 'यह पार्ट मुझे अभी नहीं मिला। हमारे पास नहीं है। किस गाड़ी के लिए चाहिए?', /नहीं मिला/gu],
  ] as const)(
    '%s: a model that already says it honestly does not get the guard sentence on top (live 2026-12-16)',
    (style, text, honest) => {
      const out = guardText(text, style, { guess: null, nearShown: false, savedVehicle: null });
      expect(out.match(honest)).toHaveLength(1);
      expect(flatDenial(out)).toBe(false);
      expect(out).toMatch(/[?]/u);
    },
  );
  it('a plain "could not find, which vehicle?" passes', () => {
    const ok = "I couldn't find that exact one yet. Which vehicle is it for?";
    expect(flatDenial(ok)).toBe(false);
    expect(claimsPart(ok)).toBe(false);
    expect(guardText(ok, 'en', { guess: null, nearShown: false, savedVehicle: null })).toBe(ok);
  });
  it('a reply that asks nothing keeps its words and gets the one missing question added', () => {
    const r = guardUnmatchedReply('Noted.', 'en', {
      guess: guessPartKind('6203'),
      nearShown: false,
      savedVehicle: null,
    });
    expect(r.mode).toBe('asked');
    expect(r.text).toBe('Noted. Where is it fitted: a wheel, the alternator or somewhere else?');
  });
  it('a denial, a claim, an empty reply or no question is swapped for the fallback', () => {
    const input = { guess: guessPartKind('6203'), nearShown: false, savedVehicle: null };
    for (const bad of ["We don't have 6203.", 'Yes we have it.', '']) {
      const out = guardText(bad, 'en', input);
      expect(out).toContain("couldn't find that exact one yet");
      expect(out).toMatch(/\?/u);
      expect(flatDenial(out)).toBe(false);
      expect(claimsPart(out)).toBe(false);
    }
  });
});

describe('a model reply that admits the miss in its own words', () => {
  it.each([
    "I couldn't find 6309-2RS in our catalogue.",
    'This number is not in the MechDost catalogue.',
    '12N7 battery mere search mein nahi mili.',
    'Ye exact part abhi catalogue mein nahi mila.',
    'यह पार्ट हमारे कैटलॉग में नहीं है।',
  ])('"%s" is a flat denial', (t) => {
    expect(flatDenial(t)).toBe(true);
  });
  it('admitsMiss sees "could not find" in three languages but not a found product', () => {
    expect(admitsMiss("I couldn't find an exact 40B20L.")).toBe(true);
    expect(admitsMiss('Abhi ye exact wala nahi mila.')).toBe(true);
    expect(admitsMiss('The closest Exide match I found is the Mileage 35Ah.')).toBe(true);
    expect(admitsMiss('यह मुझे अभी नहीं मिला।')).toBe(true);
    expect(admitsMiss('The Exide Mileage 35Ah is Rs 4,321 and available to order.')).toBe(false);
  });
  it('only the denying sentence goes: the useful rest and the question stay', () => {
    const out = guardText(
      "I couldn't find 6309-2RS in our catalogue. The closest is SKF 6204, but it is a different size, so please check it fits. Which model year is your Splendor?",
      'en',
      { guess: null, nearShown: true, savedVehicle: null },
    );
    expect(out).toBe(
      "I couldn't find that exact one yet. The closest is SKF 6204, but it is a different size, so please check it fits. Which model year is your Splendor?",
    );
  });
  it('Hinglish keeps its own words around the dropped sentence', () => {
    const out = guardText(
      'Hi Asha, 12N7 battery mere search mein nahi mili. Kya aap Activa ke liye dhoondh rahe hain?',
      'hinglish',
      { guess: null, nearShown: false, savedVehicle: 'Honda Activa' },
    );
    expect(out).toContain('Ye exact wala abhi mujhe nahi mila.');
    expect(out).toContain('Kya aap Activa ke liye dhoondh rahe hain?');
    expect(out).not.toContain('search mein nahi');
  });
});

describe('the fixed fallback (three languages, one question, a guess said as a guess)', () => {
  it.each(['en', 'hi', 'hinglish'] as const)('%s', (style) => {
    for (const code of ['6203', '10W-30', '185/65 R15', '40B20L', null]) {
      const text = unmatchedFallback(style, {
        guess: code ? guessPartKind(code) : null,
        nearShown: true,
        savedVehicle: null,
      });
      expect(flatDenial(text)).toBe(false);
      expect(claimsPart(text)).toBe(false);
      expect(text.match(/[?]/gu)).toHaveLength(1);
      if (code) expect(text).toContain(code);
    }
  });
  it('a saved vehicle turns the question into a yes or no', () => {
    expect(
      unmatchedFallback('en', { guess: null, nearShown: false, savedVehicle: 'Honda Activa' }),
    ).toContain('Is it for your Honda Activa?');
  });
  it('says it is a guess and never states fitment', () => {
    const t = unmatchedFallback('en', { guess: guessPartKind('6203'), nearShown: false, savedVehicle: null });
    expect(t).toContain('only a guess');
    expect(t).not.toMatch(/fits|compatible|replaces/iu);
  });
});

describe('looser searches in code', () => {
  it('drops the suffix, tries the part type and the brand', () => {
    expect(nearQueries('6203-2RS', guessPartKind('6203-2RS'))).toEqual(['6203', 'bearing']);
    expect(nearQueries('eksaid 40b20l', guessPartKind('40B20L'))).toContain('exide battery');
  });
  it('returns up to three close products, never more', async () => {
    const { data } = store({ '6203': [hit('a'), hit('b'), hit('c'), hit('d')] });
    expect(await nearMatches(data, ctx, '6203-2RS', guessPartKind('6203-2RS'))).toHaveLength(3);
  });
  it('nothing close gives an empty list', async () => {
    const { data } = store({});
    expect(await nearMatches(data, ctx, '6999', null)).toEqual([]);
  });
});

describe('the website link never opens an empty search', () => {
  it('links the shop search when it has results', async () => {
    const { data } = store({ '6203': [hit('a')] });
    expect(await websiteLink(data, ctx, { query: 'bearing 6203', guess: guessPartKind('6203') })).toEqual({
      path: '/shop?q=6203',
      kind: 'search',
    });
  });
  it('else the guessed category when it has products', async () => {
    const { data } = store({ bearing: [hit('a')] });
    expect(await websiteLink(data, ctx, { query: '6999', guess: guessPartKind('6203') })).toEqual({
      path: '/shop?category=bearings',
      kind: 'category',
    });
  });
  it('else the whole shop', async () => {
    const { data } = store({});
    expect(await websiteLink(data, ctx, { query: '6999', guess: guessPartKind('6203') })).toEqual({
      path: '/shop',
      kind: 'shop',
    });
    expect(await websiteLink(data, ctx, { query: 'zzz qqq', guess: null })).toEqual({
      path: '/shop',
      kind: 'shop',
    });
  });
  it('puts nothing but a part number or catalogue words in the search, never a name or an email', async () => {
    const { data, asked } = store({ '6203': [hit('a')], battery: [hit('b')] });
    const named = await websiteLink(data, ctx, { query: 'Rahul Sharma rahul@gmail.com 6203', guess: null });
    expect(named.path).toBe('/shop?q=6203');
    const words = await websiteLink(data, ctx, { query: 'Priya Verma battery chahiye', guess: null });
    expect(words.path).toBe('/shop?q=battery');
    for (const q of asked) expect(q).not.toMatch(/rahul|sharma|priya|verma|@/iu);
    const none = await websiteLink(data, ctx, { query: 'राहुल शर्मा CG04AB1234', guess: null });
    expect(none.path).toBe('/shop');
  });
  it('is tagged for the bot and carries no part tag', () => {
    const url = taggedWebsiteUrl('https://mechdost.com', 'hi', { path: '/shop?q=6203', kind: 'search' });
    expect(url).toBe(
      'https://mechdost.com/hi/shop?q=6203&utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=product',
    );
  });
});

describe('the second miss on the same part (compared in memory)', () => {
  const link = 'More options on the website: https://mechdost.com/shop?q=6203';
  it('the same ask after a reply that carried the website line', () => {
    expect(
      isSecondMiss([
        { role: 'user', text: 'bearing 6203 chahiye' },
        { role: 'assistant', text: `Not found yet. Where is it fitted?\n\n${link}` },
        { role: 'user', text: '6203 bhai kuch to batao' },
      ]),
    ).toBe(true);
  });
  it('a different part, or no earlier miss, is a first miss', () => {
    expect(
      isSecondMiss([
        { role: 'user', text: 'bearing 6203 chahiye' },
        { role: 'assistant', text: `Not found yet.\n\n${link}` },
        { role: 'user', text: 'brake pad for Swift' },
      ]),
    ).toBe(false);
    expect(
      isSecondMiss([
        { role: 'user', text: '6203' },
        { role: 'assistant', text: 'Here is bearing 6203 at Rs 180.' },
        { role: 'user', text: '6203 again' },
      ]),
    ).toBe(false);
  });
  it('the Hindi and Hinglish website lines count too', () => {
    for (const lead of ['वेबसाइट पर और विकल्प:', 'Website par aur options:'])
      expect(
        isSecondMiss([
          { role: 'user', text: '6203' },
          { role: 'assistant', text: `${lead} https://mechdost.com/shop` },
          { role: 'user', text: '6203' },
        ]),
      ).toBe(true);
  });
  it('same ask: shared number or most words', () => {
    expect(sameAsk('6203-2RS chahiye', 'bhai 6203 2RS')).toBe(true);
    expect(sameAsk('brake pad swift', 'brake pad swift please')).toBe(true);
    expect(sameAsk('brake pad swift', 'engine oil activa')).toBe(false);
  });
});

describe('the context block for the model', () => {
  it('tells it to ask one question, never deny, never claim, and not to repeat what is known', () => {
    const c = unmatchedContext({
      guess: guessPartKind('6203'),
      nearShown: true,
      savedVehicle: null,
      remembered: 'vehicle Splendor',
      missing: null,
    });
    expect(c).toContain('Never answer "we do not have it"');
    expect(c).toContain('Ask NO question');
    expect(c).toContain('a guess');
    expect(c).toContain('never ask again');
    expect(c).toContain('may fit');
  });
});

describe('an oil grade, tyre size or battery size is a spec to search, then one question', () => {
  const none = { vehicle: null, position: null, engine: null, brand: null, pin: null, part: null };
  it('oil: show the oils found, ask petrol, diesel or bike', () => {
    const c = specSearchContext(guessPartKind('10W-30'), none, null);
    expect(c).toContain('oil grade');
    expect(c).toContain('Show the products found');
    expect(c).toContain('petrol, diesel or bike');
  });
  it('asks nothing when the thread already said it', () => {
    expect(specSearchContext(guessPartKind('10W-30'), { ...none, engine: 'bike' }, null)).toContain(
      'Ask NO question',
    );
    expect(
      specSearchContext(guessPartKind('185/65 R15'), { ...none, vehicle: 'Maruti Swift' }, null),
    ).toContain('Ask NO question');
  });
  it('tyre and battery ask the vehicle', () => {
    expect(specSearchContext(guessPartKind('185/65 R15'), none, null)).toContain('which vehicle and model');
    expect(specSearchContext(guessPartKind('40B20L'), none, null)).toContain('which vehicle and model');
  });
  it('nothing for a code that is not a spec', () => {
    expect(specSearchContext(guessPartKind('6203'), none, null)).toBeNull();
    expect(specSearchContext(null, none, null)).toBeNull();
  });
});
