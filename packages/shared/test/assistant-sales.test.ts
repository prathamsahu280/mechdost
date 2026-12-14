import { describe, expect, it } from 'vitest';
import { alreadyInvited, declinesSales, hasTrouble, salesAllowed } from '../src/assistant-sales';

describe('declinesSales', () => {
  it.each([
    'not interested',
    'No thanks',
    'please stop messaging me',
    "I don't want anything",
    'mujhe nahi chahiye',
    'interested nahi hu',
    'mat bhejo',
    'मुझे नहीं चाहिए',
    'बंद करो',
  ])('%s', (q) => {
    expect(declinesSales(q)).toBe(true);
  });
  it('does not fire on ordinary questions', () => {
    for (const q of [
      'price of 35Ah battery',
      'bike ke liye tyre batao',
      'exide battery kitne ka hai',
      'सस्ता इंजन ऑयल',
    ])
      expect(declinesSales(q)).toBe(false);
  });
});

describe('hasTrouble', () => {
  it.each([
    'I want a refund',
    'my order is not delivered',
    'this is a scam, worst service',
    'where is my order',
    'part damaged',
    'wrong part sent',
    'mera order abhi tak nahi aaya',
    'shikayat hai',
    'पैसे वापस चाहिए',
    'मेरा ऑर्डर कहाँ है',
  ])('%s', (q) => {
    expect(hasTrouble(q)).toBe(true);
  });
  it('does not fire on a shopping question', () => {
    for (const q of ['35Ah battery for Swift', 'oil change price', 'tyre ka rate'])
      expect(hasTrouble(q)).toBe(false);
  });
});

describe('salesAllowed', () => {
  it('remembers an earlier "no" for the whole conversation', () => {
    expect(salesAllowed('price of ceat tyre', [])).toBe(true);
    expect(salesAllowed('price of ceat tyre', ['not interested'])).toBe(false);
    expect(salesAllowed('price of ceat tyre', ['hello', 'where is my order'])).toBe(false);
  });
});

describe('alreadyInvited', () => {
  it('spots the sign-up link in an earlier reply', () => {
    expect(alreadyInvited(['hello'])).toBe(false);
    expect(
      alreadyInvited([
        'New here? https://mechdost.com/login?utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=signup',
      ]),
    ).toBe(true);
  });
});
