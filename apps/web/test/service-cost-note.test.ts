import { describe, expect, it } from 'vitest';
import { inspectNoteKey } from '@/components/workshops/services/service-facts';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

const range = { minPaise: 50_000, maxPaise: 90_000 };

describe('services sheet cost wording', () => {
  it('says "This is an estimate" only when a figure is shown', () => {
    expect(inspectNoteKey({ est2w: null, est4w: null }, ['2W', '4W'])).toBe('inspectNoteNone');
    expect(inspectNoteKey({ est2w: range, est4w: null }, ['4W'])).toBe('inspectNoteNone');
    expect(inspectNoteKey({ est2w: range, est4w: null }, ['2W'])).toBe('inspectNote');
    expect(inspectNoteKey({ est2w: null, est4w: range }, ['2W', '4W'])).toBe('inspectNote');
  });

  it('has the no-figure label and note in English and Hindi, never "estimate" as the label', () => {
    for (const m of [en.serviceGrid, hi.serviceGrid]) {
      expect(m.costLabel.length).toBeGreaterThan(0);
      expect(m.inspectNoteNone.length).toBeGreaterThan(0);
    }
    expect(en.serviceGrid.costLabel).not.toMatch(/estimat/i);
    expect(en.serviceGrid.inspectNoteNone).not.toMatch(/^This is an estimate/);
  });
});
