/**
 * "You save" line (founder 2026-12-12: "a per order saving ... that would show to the customers"; decision 2026-12-13).
 * One calm line: hidden at 0, the amount from the server, no tick, English and Hindi, success tokens only.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { SavingLine } from '../src/components/savings/saving-line';

const render = (locale: 'en' | 'hi', paise: number, variant: 'checkout' | 'row') =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: locale === 'hi' ? hi : en,
      timeZone: 'Asia/Kolkata',
      children: createElement(SavingLine, { paise, variant }),
    }),
  );

describe('SavingLine', () => {
  it('shows "You save ₹X on this order" in the checkout summary and "You save ₹X" on a list row', () => {
    expect(render('en', 38_000, 'checkout')).toContain('You save ₹380 on this order');
    expect(render('en', 38_000, 'row')).toContain('You save ₹380');
  });
  it('is Hindi on /hi, with the amount in Latin digits', () => {
    expect(render('hi', 38_000, 'checkout')).toContain('इस ऑर्डर पर आपकी बचत ₹380');
    expect(render('hi', 38_000, 'row')).toContain('आपकी बचत ₹380');
  });
  it('renders nothing at 0 (no layout, no empty tile)', () => {
    expect(render('en', 0, 'checkout')).toBe('');
    expect(render('en', 0, 'row')).toBe('');
  });
  it('uses only the existing success tokens and no tick or icon', () => {
    const html = render('en', 100, 'checkout');
    expect(html).toContain('bg-success-bg');
    expect(html).toContain('text-success');
    expect(html).not.toMatch(/<svg|✓|✔/);
  });
});
