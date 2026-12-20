/** The delivery line in words (founder 2026-12-21): IST dates, ranges, the 24-hour wording, never a made-up date. */
import { describe, expect, it } from 'vitest';
import type { DeliveryLabels } from '../src/lib/delivery/labels';
import { fill, promiseText } from '../src/lib/delivery/text';

const labels = {
  within24h: 'Delivery within 24 hours',
  byDate: 'Get it by {date}',
} as DeliveryLabels;

describe('promiseText', () => {
  it('says a single date with its weekday', () => {
    expect(promiseText({ kind: 'date', date: '2026-12-23' }, labels, 'en')).toBe('Get it by Wed, 23 Dec');
  });
  it('says a range once, month shared', () => {
    expect(promiseText({ kind: 'range', from: '2026-12-23', to: '2026-12-25' }, labels, 'en')).toBe(
      'Get it by 23–25 Dec',
    );
  });
  it('keeps the 1-day offers on the 24-hour wording', () => {
    expect(promiseText({ kind: 'within_24h' }, labels, 'en')).toBe('Delivery within 24 hours');
  });
  it('gives nothing when no date may be promised', () => {
    expect(promiseText({ kind: 'none' }, labels, 'en')).toBeNull();
  });
  it('uses Latin digits in Hindi', () => {
    const text = promiseText({ kind: 'date', date: '2026-12-23' }, labels, 'hi');
    expect(text).toMatch(/23/);
    expect(text).not.toMatch(/[०-९]/);
  });
});

describe('fill', () => {
  it('fills known names and blanks unknown ones', () => {
    expect(fill('Deliver to {pin} {x}', { pin: '492001' })).toBe('Deliver to 492001 ');
  });
});
