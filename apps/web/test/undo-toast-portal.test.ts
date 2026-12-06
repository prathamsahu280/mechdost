import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Founder 2026-12-06: "the notification removed popup came at the top on desktop". The toast is `position: fixed`
 * at the bottom, but the bell renders it inside the sticky header, whose transform/backdrop filter makes `fixed`
 * relative to the header. It must be portalled to <body> so the bottom of the screen is the screen's.
 */
describe('undo toast placement', () => {
  it('is portalled to the document body', () => {
    const src = readFileSync(join(__dirname, '..', 'src', 'components', 'notices', 'undo-toast.tsx'), 'utf8');
    expect(src).toContain("from 'react-dom'");
    expect(src).toMatch(/createPortal\([\s\S]*document\.body,?\s*\)/u);
  });
});
