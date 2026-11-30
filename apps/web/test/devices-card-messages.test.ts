import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Live bug 2026-11-29 (founder: "the profile page is still not opening … something went wrong"): the device list read
 * `useMessages().gstStates` for the rough place, but the account layout never shipped the `gstStates` namespace to the
 * browser, so `Object.entries(undefined)` crashed Account → Profile for every customer with a device row.
 * `client-messages-coverage` only sees `useTranslations('ns')`, not `useMessages().ns`.
 */
const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

describe('device list messages', () => {
  it('the account layout ships the gstStates namespace the device list reads', () => {
    expect(read('app/[locale]/account/layout.tsx')).toMatch(/'gstStates'/);
  });

  it('the device list never crashes when a namespace is missing', () => {
    const card = read('components/account/devices-card.tsx');
    expect(card).toMatch(/\{ \.\.\.shipped\.gstStates \}/);
    expect(card).not.toMatch(/Object\.entries\(useMessages\(\)\.gstStates\)/);
  });
});

// Visual review 2026-11-30: a wrapped meta line started with "· Active 2 days ago"; the dot stays with the place.
describe('device meta line', () => {
  it('joins place and time with a non-breaking space before the dot', () => {
    expect(read('components/account/devices-card.tsx')).toContain(".join('\u00a0· ')");
  });
});
