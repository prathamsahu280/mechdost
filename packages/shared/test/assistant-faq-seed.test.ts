import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';
import {
  clusterQuestions,
  detectReplyStyle,
  matchFaq,
  needsLiveData,
  type FaqCandidate,
} from '../src/assistant';

interface Seed {
  key: string;
  answer: { en: string; hi: string; hinglish: string };
  phrasings: { en: string[]; hi: string[]; hinglish: string[] };
}
const seed = JSON.parse(
  readFileSync(new URL('../../db/seed/assistant-faqs.json', import.meta.url), 'utf8'),
) as Seed[];
const entries: FaqCandidate[] = seed.map((s) => ({ id: s.key, phrasings: s.phrasings }));

it('roadside help: "a mechanic or a workshop" comes, since either can be sent (founder 2026-12-22)', () => {
  const stored = seed.find((s) => s.key === 'roadside-what-is')?.answer;
  expect(stored?.en).toContain('mechanic or workshop');
  expect(stored?.hi).toContain('मैकेनिक या वर्कशॉप');
  expect(stored?.hinglish).toContain('mechanic ya workshop');
  expect(en.policies.service.pickupBody).toContain('a verified mechanic or workshop comes to you');
  expect(hi.policies.service.pickupBody).toContain('मैकेनिक या वर्कशॉप आपके पास आता है');
});

describe('FAQ seed against the free matcher (founder 2026-12-01: good 0-API answers)', () => {
  it('almost every seed phrasing finds its own entry', () => {
    const misses: string[] = [];
    let total = 0;
    for (const s of seed)
      for (const p of [...s.phrasings.en, ...s.phrasings.hi, ...s.phrasings.hinglish]) {
        if (needsLiveData(p)) continue;
        total++;
        const hit = matchFaq(p, entries);
        if (hit?.id !== s.key) misses.push(`${s.key}: "${p}" -> ${hit?.id ?? 'none'}`);
      }
    if (misses.length > 0)
      console.warn(`seed self-match misses ${String(misses.length)}/${String(total)}`, misses);
    expect(misses.length / total).toBeLessThan(0.15);
  });

  it('never answers a live-data question from the FAQ', () => {
    for (const q of [
      'price of exide battery',
      'mera order kab aayega',
      'MD-RPR-2026-7K3Q9X status',
      'कीमत कितनी है',
      'will this tyre fit my swift',
    ])
      expect(matchFaq(q, entries), q).toBeNull();
  });

  it('answers paraphrases in all three styles', () => {
    const asked = ['can i pay cash on delivery', 'cod milega kya', 'क्या कैश ऑन डिलीवरी है'];
    for (const q of asked) expect(matchFaq(q, entries), q).not.toBeNull();
  });

  it('a free answer costs well under 5 ms of CPU (founder: do not slow the API down)', () => {
    const asked = [
      'refund kab milega',
      'do you deliver to my area',
      'क्या कैश ऑन डिलीवरी है',
      'how do i book a workshop',
    ];
    matchFaq(asked[0] ?? '', entries); // warm the regex and synonym tables
    const runs = 200;
    const start = performance.now();
    for (let i = 0; i < runs; i++) matchFaq(asked[i % asked.length] ?? '', entries);
    const perMessage = (performance.now() - start) / runs;
    console.warn(`matchFaq over ${String(entries.length)} entries: ${perMessage.toFixed(3)} ms per message`);
    // 5 ms on a quiet machine; 10x on shared CI runners (a regression to a slow matcher is orders of magnitude).
    expect(perMessage).toBeLessThan(process.env.CI ? 50 : 5);
  });

  it('detects the reply style per message', () => {
    expect(detectReplyStyle('रिफ़ंड कब मिलेगा', 'en')).toBe('hi');
    expect(detectReplyStyle('cod milega kya', 'en')).toBe('hinglish');
    expect(detectReplyStyle('paisa wapas kaise milega', 'en')).toBe('hinglish');
    expect(detectReplyStyle('Do you deliver to Raipur?', 'hi')).toBe('en');
  });

  it('clusters the same question in three styles together, deterministically', () => {
    const items = [
      { id: '1', text: 'how do i get a refund' },
      { id: '2', text: 'refund kaise milega' },
      { id: '3', text: 'रिफ़ंड कैसे मिलेगा' },
      { id: '4', text: 'do you have helmets' },
      { id: '5', text: 'refund kaise milega bhai' },
    ];
    const a = clusterQuestions(items);
    const b = clusterQuestions([...items].reverse());
    expect(a).toEqual(b);
    const refund = a.find((c) => c.members.includes('2'));
    expect(refund?.members.sort()).toEqual(['1', '2', '3', '5']);
  });
});
