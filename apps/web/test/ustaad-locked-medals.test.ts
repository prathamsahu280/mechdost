import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

/**
 * Founder 2026-12-13: medals not yet earned looked earned. Unearned medals are drained to grey, carry a lock and the
 * words "Not earned yet" (WCAG 1.4.1: never colour alone), no tick, only tokens. Earned ones keep their metal.
 */
const medals = readFileSync(
  join(__dirname, '..', 'src', 'components', 'ustaad', 'card', 'medals.tsx'),
  'utf8',
);
const css = readFileSync(join(__dirname, '..', 'src', 'app', '[locale]', 'ustaad', 'ustaad.css'), 'utf8');

describe('unearned medals look locked', () => {
  it('an unearned disc shows a lock, an earned one its own icon', () => {
    expect(medals).toMatch(/name=\{metal \? icon : 'lock'\}/);
  });
  it('a locked medal is plain content, not a button with no action', () => {
    expect(medals).toMatch(/b\.held \? \(\s*<button/);
    expect(medals).toContain('u-medal u-medal-locked w-full');
  });
  it('the words "Not earned yet" show for every unearned medal and never a tick', () => {
    expect(medals).toContain("t('medalLocked')");
    expect(medals).not.toMatch(/name="check"|'check'|✓/);
  });
  it('the locked style is greyscale + faded artwork with tokens only, text left at full contrast', () => {
    const block = /\.u-medal-locked \.u-disc \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(block).toContain('grayscale(1)');
    expect(block).toMatch(/opacity: 0\.\d/);
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/\.u-medal-locked \.u-medal-(name|rule)[^{]*\{[^}]*opacity/);
  });
  it('the words exist in English and Hindi', () => {
    expect(en.ustaad.card.medalLocked).toBe('Not earned yet');
    expect(hi.ustaad.card.medalLocked).toBeTruthy();
    expect(hi.ustaad.card.medalLocked).not.toBe(en.ustaad.card.medalLocked);
  });
});
