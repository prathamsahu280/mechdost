import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { WorkshopExamplePreview } from '@/components/workshops/workshop-example-preview';

// Founder 2026-12-18: the Workshops tab stays, with labelled example cards while no workshop is published.
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const render = (locale: 'en' | 'hi') =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: locale === 'en' ? en : hi,
      children: createElement(WorkshopExamplePreview),
    }),
  );

describe('workshop example preview', () => {
  it('labels every card Example, has no links or buttons, and names no real workshop', () => {
    const html = render('en');
    expect(html.match(/<article/g)).toHaveLength(3);
    expect(html).toContain(
      'This is an example of how workshops will look. Workshops in your area are joining soon.',
    );
    expect(html.match(/>Example</g)?.length).toBe(4); // note chip + one per card
    expect(html).toContain('Example workshop, not a real one: Example Auto Care');
    expect(html).not.toMatch(/<a\b|<button\b|href=|✓/);
    expect(html).toContain('₹599'); // Indian grouping through formatPrice: ₹3,499
    expect(html).toContain('₹3,499');
  });

  it('is fully Hindi on /hi (Devanagari names and areas)', () => {
    const html = render('hi');
    expect(html).toContain('उदाहरण');
    expect(html).toContain('यह उदाहरण है कि वर्कशॉप कैसे दिखेंगी');
    expect(html).not.toMatch(/Example|Raipur|Telibandha/);
  });

  it('shows only when nothing is found, rendered on the server by the page (no client code)', () => {
    const src = read('../src/components/workshops/workshop-finder-api.tsx');
    const noneBlock = src.slice(src.indexOf('{noneFound ? ('), src.indexOf('{list.length > 0 ? ('));
    expect(src.match(/\{emptyPreview\}/g)).toHaveLength(1);
    expect(noneBlock).toContain('{emptyPreview}');
    expect(src).not.toContain('WorkshopExamplePreview');
    expect(src).not.toMatch(/'Example|>Example</); // wording lives in the locale files
    expect(read('../src/app/[locale]/workshops/page.tsx')).toContain(
      'emptyPreview={<WorkshopExamplePreview />}',
    );
    expect(read('../src/components/workshops/workshop-example-preview.tsx')).not.toContain("'use client'");
  });

  it('has Hindi for every new key', () => {
    for (const bundle of [en, hi]) {
      expect(Object.keys(bundle.workshopExample).sort()).toEqual([
        'a',
        'b',
        'c',
        'cardLabel',
        'note',
        'range',
        'rating',
        'tag',
      ]);
    }
  });
});
