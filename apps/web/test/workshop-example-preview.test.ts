import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { OPERATIONAL_SETTINGS } from '../../../packages/shared/src/settings';
import { SETTING_LABEL } from '@/lib/admin-setting-labels';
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
    // Audit 2026-12-18: made-up ratings and review counts mislead even with the Example tag.
    expect(html.replace(/<[^>]*>/g, ' ')).not.toMatch(/★|review|rating|[0-9]\.[0-9]/i);
    expect(html).not.toContain('lucide-star');
    expect(html).toContain('₹599'); // Indian grouping through formatPrice: ₹3,499
    expect(html).toContain('₹3,499');
  });

  it('is fully Hindi on /hi (Devanagari names and areas)', () => {
    const html = render('hi');
    expect(html).not.toMatch(/★|रिव्यू|रेटिंग/);
    expect(html).toContain('उदाहरण');
    expect(html).toContain('यह उदाहरण है कि वर्कशॉप कैसे दिखेंगी');
    expect(html).not.toMatch(/Example|Raipur|Telibandha/);
  });

  it('shows only when nothing is found, rendered on the server by the page (no client code)', () => {
    const src = read('../src/components/workshops/workshop-finder-api.tsx');
    const noneBlock = src.slice(src.indexOf('{noneFound ? ('), src.indexOf('{list.length > 0 ? ('));
    expect(src.match(/emptyPreview\}/g)).toHaveLength(1);
    expect(noneBlock).toContain('{home ? null : emptyPreview}');
    expect(src).not.toContain('WorkshopExamplePreview');
    expect(src).not.toMatch(/'Example|>Example</); // wording lives in the locale files
    const page = read('../src/app/[locale]/workshops/page.tsx');
    expect(page).toContain('emptyPreview={examplePreview ? <WorkshopExamplePreview /> : undefined}');
    expect(page).toContain('publishedWorkshopExamplePreview()');
    expect(src).toContain('{home ? null : emptyPreview}'); // never for home visits
    expect(read('../src/components/workshops/workshop-example-preview.tsx')).not.toContain("'use client'");
  });

  it('has an admin switch workshops.example_preview (default on) with English and Hindi label and help', () => {
    expect(OPERATIONAL_SETTINGS['workshops.example_preview']).toEqual({
      kind: 'boolean',
      default: true,
      globalOnly: true,
    });
    expect(SETTING_LABEL['workshops.example_preview']).toBe('api_set_workshops_example_preview');
    for (const bundle of [en, hi]) {
      const portal = bundle.portal as Record<string, string>;
      const settings = bundle.adminSettings as Record<string, string>;
      expect(portal.api_set_workshops_example_preview).toBeTruthy();
      expect(settings.help_workshops_example_preview).toBeTruthy();
    }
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
        'tag',
      ]);
    }
  });
});
