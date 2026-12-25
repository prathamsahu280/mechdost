import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_TABS,
  audienceViewed,
  TAB_SHOWS,
  analyticsPreset,
  audienceRequestFor,
  chartTicks,
  durationParts,
  formatCount,
  funnelRows,
  localName,
  matchPreset,
  rangeLabel,
  rangePreset,
  reasonLabelKey,
  sharePercent,
  shortDay,
} from '../src/lib/admin-analytics-view';

// 23:50 IST on 14 November 2026.
const NOW = new Date('2026-11-14T18:20:00Z');

describe('admin analytics view helpers', () => {
  it('builds IST date presets ending today', () => {
    expect(rangePreset(7, NOW)).toEqual({ from: '2026-11-08', to: '2026-11-14' });
    expect(rangePreset(30, NOW)).toEqual({ from: '2026-10-16', to: '2026-11-14' });
    expect(rangePreset(90, NOW)).toEqual({ from: '2026-08-17', to: '2026-11-14' });
  });

  it('gives whole percentages, null when there is nothing to divide by', () => {
    expect(sharePercent(1, 3)).toBe(33);
    expect(sharePercent(2, 3)).toBe(67);
    expect(sharePercent(0, 0)).toBeNull();
    expect(sharePercent(5, 0)).toBeNull();
  });

  it('turns the funnel into steps with conversion from the previous and the first step', () => {
    expect(
      funnelRows([
        { step: 'product_view', count: 200 },
        { step: 'add_to_cart', count: 50 },
        { step: 'checkout_started', count: 0 },
        { step: 'order_placed', count: 4 },
      ]),
    ).toEqual([
      { step: 'product_view', count: 200, ofPrevious: null, morePrevious: false, width: 100 },
      { step: 'add_to_cart', count: 50, ofPrevious: 25, morePrevious: false, width: 25 },
      { step: 'checkout_started', count: 0, ofPrevious: 0, morePrevious: false, width: 0 },
      { step: 'order_placed', count: 4, ofPrevious: null, morePrevious: false, width: 2 },
    ]);
    expect(funnelRows([{ step: 'order_placed', count: 0 }])).toEqual([
      { step: 'order_placed', count: 0, ofPrevious: null, morePrevious: false, width: 0 },
    ]);
  });

  it('never shows more than 100 % of the step before: people can add to the cart from a list', () => {
    expect(
      funnelRows([
        { step: 'product_view', count: 10 },
        { step: 'add_to_cart', count: 14 },
      ]),
    ).toEqual([
      { step: 'product_view', count: 10, ofPrevious: null, morePrevious: false, width: 71 },
      { step: 'add_to_cart', count: 14, ofPrevious: null, morePrevious: true, width: 100 },
    ]);
  });

  it('picks round axis ticks that cover the largest value', () => {
    expect(chartTicks([0, 3, 7])).toEqual([0, 5, 10]);
    expect(chartTicks([0, 0])).toEqual([0, 1]);
    expect(chartTicks([120_000, 950_000])).toEqual([0, 500_000, 1_000_000]);
    expect(chartTicks([11])).toEqual([0, 10, 20]);
  });

  it('formats counts with Indian grouping in both languages', () => {
    expect(formatCount(1234567, 'en')).toBe('12,34,567');
    expect(formatCount(1234567, 'hi')).toBe('12,34,567');
  });

  it('splits a duration into a unit for the locale strings', () => {
    expect(durationParts(45)).toEqual({ unit: 's', value: 45 });
    expect(durationParts(90)).toEqual({ unit: 'min', value: 2 });
    expect(durationParts(5400)).toEqual({ unit: 'h', value: 2 });
  });

  it('labels an IST day briefly', () => {
    expect(shortDay('2026-11-01', 'en')).toBe('1 Nov');
    expect(shortDay('2026-11-01', 'hi')).toMatch(/^1 नव/);
  });

  it('maps reason codes to the order namespace, unknown codes to "other"', () => {
    expect(reasonLabelKey('cancelled', 'changed_mind')).toBe('cancelReason_changed_mind');
    expect(reasonLabelKey('rejected', 'all_shops_declined')).toBe('rejectReason_all_shops_declined');
    expect(reasonLabelKey('cancelled', 'legacy_code')).toBe('cancelReason_other');
  });

  it('shows the Hindi name on /hi when there is one', () => {
    expect(localName({ name: 'Sharma Auto Parts', nameHi: 'शर्मा ऑटो पार्ट्स' }, 'hi')).toBe('शर्मा ऑटो पार्ट्स');
    expect(localName({ name: 'Sharma Auto Parts', nameHi: null }, 'hi')).toBe('Sharma Auto Parts');
    expect(localName({ name: 'Sharma Auto Parts', nameHi: 'शर्मा' }, 'en')).toBe('Sharma Auto Parts');
  });

  it('one range for the whole tab: the five presets in IST days (founder 2026-12-20)', () => {
    expect(analyticsPreset('today', NOW)).toEqual({ from: '2026-11-14', to: '2026-11-14' });
    expect(analyticsPreset('yesterday', NOW)).toEqual({ from: '2026-11-13', to: '2026-11-13' });
    expect(analyticsPreset(7, NOW)).toEqual({ from: '2026-11-08', to: '2026-11-14' });
    // 00:10 IST on the 15th is still the 14th in UTC: the IST day wins.
    expect(analyticsPreset('today', new Date('2026-11-14T18:40:00Z'))).toEqual({
      from: '2026-11-15',
      to: '2026-11-15',
    });
    expect(matchPreset({ from: '2026-11-13', to: '2026-11-13' }, NOW)).toBe('yesterday');
    expect(matchPreset({ from: '2026-08-17', to: '2026-11-14' }, NOW)).toBe(90);
    expect(matchPreset({ from: '2026-11-01', to: '2026-11-05' }, NOW)).toBeNull();
  });

  it('asks the Audience API for its preset when it has one, else for the same dates', () => {
    expect(audienceRequestFor(analyticsPreset('yesterday', NOW), NOW)).toEqual({ range: 'yesterday' });
    expect(audienceRequestFor(analyticsPreset('today', NOW), NOW)).toEqual({ range: 'today' });
    expect(audienceRequestFor(analyticsPreset(7, NOW), NOW)).toEqual({ range: '7d' });
    expect(audienceRequestFor(analyticsPreset(30, NOW), NOW)).toEqual({ range: '30d' });
    expect(audienceRequestFor(analyticsPreset(90, NOW), NOW)).toEqual({
      from: '2026-08-17',
      to: '2026-11-14',
    });
    expect(audienceRequestFor({ from: '2026-11-01', to: '2026-11-05' }, NOW)).toEqual({
      from: '2026-11-01',
      to: '2026-11-05',
    });
  });

  it('writes the active range in words', () => {
    expect(rangeLabel('2026-12-20', '2026-12-20', 'en')).toBe('20 Dec 2026');
    expect(rangeLabel('2026-11-21', '2026-12-20', 'en')).toMatch(/21 Nov\s*[–-]\s*20 Dec 2026/);
  });
});

/** What a tab shows decides what it asks for and what it records (links report review, 2026-12-24). */
describe('the tabs of Admin → Analytics', () => {
  it('only Overview and Workshops need the dashboard: a new date on Links or Growth does not load it unseen', () => {
    expect(ANALYTICS_TABS.filter((t) => TAB_SHOWS[t].dashboard)).toEqual(['overview', 'workshops']);
    expect(ANALYTICS_TABS.filter((t) => TAB_SHOWS[t].range)).toEqual([
      'overview',
      'workshops',
      'links',
      'whatsapp',
    ]);
    expect(ANALYTICS_TABS.filter((t) => TAB_SHOWS[t].city)).toEqual(['overview', 'workshops']);
  });

  it('a date preset counts as a look at the visitors box only where that box is on screen', () => {
    expect(audienceViewed('overview', true, 7)).toEqual({ range: '7d', from: 'analytics' });
    expect(audienceViewed('overview', true, 90)).toEqual({ range: 'custom', from: 'analytics' });
    expect(audienceViewed('overview', false, 7)).toBeNull();
    for (const tab of ['workshops', 'growth', 'links', 'whatsapp'] as const)
      expect(audienceViewed(tab, true, 7), tab).toBeNull();
  });
});
