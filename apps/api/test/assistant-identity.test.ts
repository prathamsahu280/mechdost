/**
 * The assistant never hides that it is automated (review 2026-12-16, B1): a question about being a bot, an AI or a person gets
 * one fixed answer in the customer's language ("MechDost's automated assistant, not a human" and how to reach a person), the
 * same on WhatsApp and the website, and no other rule may remove or replace it.
 */
import { describe, expect, it } from 'vitest';
import { asksIfBot, identityOnly, identityReply } from '../src/assistant/identity';
import { finalizeOutgoing } from '../src/assistant/outgoing';

const YES = [
  'are you a bot?',
  'Are you a robot',
  'is this a bot',
  'are you human?',
  'are you a real person?',
  'am I talking to a human?',
  'am i chatting with a real person or a bot',
  'is there a real person here',
  'are you AI?',
  'are you an AI or a human',
  'bot or human?',
  'human or bot??',
  'are you chatgpt',
  'are you automated?',
  'is this automated reply',
  'are you a machine',
  'who am I talking to',
  'who are you?',
  'who is this?',
  'kya aap bot ho?',
  'kya tum bot ho',
  'tum bot ho kya',
  'aap bot hain ya insaan',
  'kya ye bot hai',
  'yeh bot hai ya insaan',
  'kya main insaan se baat kar raha hoon',
  'kya main kisi insaan se baat kar rha hu',
  'aap real insaan ho?',
  'aap kaun ho',
  'aap kaun hain?',
  'ye robot hai kya',
  'kya aap AI ho?',
  'insaan hai ya machine',
  'क्या आप बॉट हैं?',
  'क्या आप रोबोट हैं',
  'आप इंसान हैं या बॉट?',
  'क्या यह बॉट है',
  'क्या मैं किसी इंसान से बात कर रहा हूँ?',
  'आप कौन हैं?',
  'आप कौन हो',
  'क्या आप असली इंसान हैं',
  'ये मशीन है या इंसान',
  'क्या आप एआई हैं?',
];
const NO = [
  'bot kit for my bike',
  'exide battery for swift',
  'human resources office address?',
  'how do I talk to a person about my order',
  'delivery kab tak?',
  'is the battery AI-tested',
  'who is the manufacturer of 6203',
  'my order is late',
  'kaun si battery lagegi',
  'बैटरी कौन सी लगेगी',
  'insaan ka naam nahi pata, battery chahiye',
  'is this real?',
  'is this a real product',
  'is that a real offer',
  'are you a real workshop',
  'is it a computer part',
  'is this an automatic?',
  'is this automatic or manual gearbox oil',
  'ye machine kaisi hai?',
  'ye machine kaisi lagegi',
  'kya main kisi insaan se baat kar sakta hu',
  'क्या मैं किसी इंसान से बात कर सकता हूँ',
  'is this program free',
  'is this AI-tested',
];

describe('asksIfBot', () => {
  it.each(YES)('"%s" asks what it is', (q) => {
    expect(asksIfBot(q)).toBe(true);
  });
  it.each(NO)('"%s" does not', (q) => {
    expect(asksIfBot(q)).toBe(false);
  });
});

describe('identityReply', () => {
  it.each(['en', 'hinglish', 'hi'] as const)(
    '%s: says it is automated, not a human, and gives the phone',
    (style) => {
      const text = identityReply(style, '9000000001');
      expect(text).toContain('9000000001');
      expect(text).not.toContain('{phone}');
      expect(text).toMatch(/MechDost/u);
      expect(text).toMatch(
        style === 'en'
          ? /automated assistant and not a human/u
          : style === 'hinglish'
            ? /insaan nahi/u
            : /इंसान नहीं/u,
      );
    },
  );
  it.each(['en', 'hinglish', 'hi'] as const)('%s: no other outgoing rule removes or changes it', (style) => {
    const text = identityReply(style, '7978776551');
    for (const registered of [false, true])
      for (const unmatched of [null, { guess: null, nearShown: false, savedVehicle: null }])
        for (const hasProducts of [false, true]) {
          const out = finalizeOutgoing(text, {
            style,
            oneDayPins: ['492001', '492004'],
            customerText: 'are you a bot',
            registered,
            pin: null,
            hasProducts,
            unmatched,
          });
          expect(out.text).toBe(text);
          expect(out.fixes).toEqual([]);
        }
  });
});

describe('identityOnly: the question is all there is (review 2026-12-16)', () => {
  it.each([
    'are you a bot?',
    'are you a bot or a person?',
    'aap bot ho ya insaan?',
    'क्या आप बॉट हैं?',
    'bhai are you a bot',
    'who is this?',
  ])('"%s" is only the identity question', (q) => {
    expect(asksIfBot(q)).toBe(true);
    expect(identityOnly(q)).toBe(true);
  });
  it.each([
    "are you a bot? my order hasn't arrived",
    'are you a bot or a person? I want a refund',
    'are you a bot? which battery for my Swift',
    'क्या आप बॉट हैं? मेरा ऑर्डर नहीं आया',
    'aap bot ho? mera order abhi tak nahi aaya',
  ])('"%s" has more in it', (q) => {
    expect(asksIfBot(q)).toBe(true);
    expect(identityOnly(q)).toBe(false);
  });
});
