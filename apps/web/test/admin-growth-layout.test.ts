/**
 * Growth tab layout guard (audit run 46655118833, 2026-12-01): the cohort and breakdown tables made the whole page
 * scroll sideways on phones (273–339 px), because their cards sat in grid/flex items with the default `min-width:
 * auto`, so the card grew to the table's width instead of letting the table's ScrollRegion scroll. Every card in the
 * Growth tab must be `min-w-0`, and tile labels must wrap (long Hindi labels).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import hi from '../../../packages/shared/src/i18n/hi.json';

const src = readFileSync(resolve(__dirname, '../src/components/portal/admin-growth-api.tsx'), 'utf8');

describe('admin-growth-api layout', () => {
  it('gives every card min-w-0 so wide tables scroll inside their region, never the page', () => {
    const cards = [...src.matchAll(/className=\{(?:`[^`]*\$\{adminCard\}[^`]*`|adminCard)\}/g)].map(
      (m) => m[0],
    );
    expect(cards.length).toBeGreaterThan(5);
    expect(cards.filter((c) => !c.includes('min-w-0'))).toEqual([]);
  });

  it('lets tile labels and hints wrap', () => {
    expect(src).toMatch(/<dt className="[^"]*break-words/);
  });
});

describe('growth Hindi copy (audit run 46662579857: "English on /hi: DAU, WAU, MAU, whatsapp")', () => {
  it('uses no English abbreviations or lower-case codes in visible Hindi text', () => {
    const text = Object.values(hi.growth).join(' ');
    expect(text).not.toMatch(/\b(DAU|WAU|MAU)\b/);
    expect(text).not.toMatch(/whatsapp/);
  });
});
