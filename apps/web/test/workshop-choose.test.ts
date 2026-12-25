/**
 * "Let MechDost choose" on /workshops (founder 2026-12-25): the form is a pop-up, and the offer never stands on the page
 * twice. Which block shows, what the address says while the pop-up is open, and how it goes back.
 */
import { describe, expect, it } from 'vitest';
import {
  chooseCard,
  chooseClosedUrl,
  chooseEntry,
  chooseIsOpen,
  chooseOpenUrl,
} from '../src/lib/workshop-choose';

describe('which block offers "Let MechDost choose"', () => {
  it('nothing found: only the empty state offers it, with or without a chosen service', () => {
    expect(chooseCard({ home: false, noneFound: true, service: false })).toBe('none');
    expect(chooseCard({ home: false, noneFound: true, service: true })).toBe('none');
  });
  it('before a search, while searching and with results: the card, on top once a service is chosen', () => {
    expect(chooseCard({ home: false, noneFound: false, service: false })).toBe('below');
    expect(chooseCard({ home: false, noneFound: false, service: true })).toBe('top');
  });
  it('home visits keep their own sentence under the results, never an offer', () => {
    for (const noneFound of [true, false])
      for (const service of [true, false])
        expect(chooseCard({ home: true, noneFound, service })).toBe('home_note');
  });
});

describe('the address of the pop-up', () => {
  const AT = 'https://mechdost.com';
  it('opens beside what the address already says, and closing leaves exactly that', () => {
    const page = `${AT}/hi/workshops?service=battery&vehicle=4W&group=fix`;
    const open = chooseOpenUrl(page, 'empty');
    expect(open).toBe('/hi/workshops?service=battery&vehicle=4W&group=fix&choose=1');
    expect(chooseClosedUrl(AT + open)).toBe('/hi/workshops?service=battery&vehicle=4W&group=fix');
  });
  it('"Describe the problem" keeps its old address, so links already sent out work', () => {
    expect(chooseOpenUrl(`${AT}/workshops`, 'not_sure', '4W')).toBe('/workshops?describe=1&vehicle=4W');
    expect(chooseIsOpen(new URLSearchParams('describe=1'))).toBe(true);
    expect(chooseClosedUrl(`${AT}/workshops?service=inspection_diagnosis&vehicle=2W&describe=1`)).toBe(
      '/workshops?service=inspection_diagnosis&vehicle=2W',
    );
  });
  it('never two dialogs in one address: a service sheet named there is dropped', () => {
    expect(chooseOpenUrl(`${AT}/workshops?open=battery`, 'card')).toBe('/workshops?choose=1');
  });
  it('is open only for the value 1', () => {
    expect(chooseIsOpen(new URLSearchParams('choose=1'))).toBe(true);
    for (const q of ['', 'choose=', 'choose=0', 'describe=yes', 'service=battery'])
      expect(chooseIsOpen(new URLSearchParams(q)), q).toBe(false);
  });
});

describe('who opened it (kept in the history entry, so Back and a reload know)', () => {
  it('a button leaves its code; anything else is a link', () => {
    for (const entry of ['empty', 'card', 'not_sure'] as const)
      expect(chooseEntry({ mdChoose: entry })).toBe(entry);
    for (const state of [null, undefined, {}, { mdChoose: 'x' }, { mdChoose: 3 }, 'card'])
      expect(chooseEntry(state)).toBe('link');
  });
});
