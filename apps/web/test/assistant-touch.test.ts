/**
 * "Ask MechDost" on touch screens (founder 2026-12-03, Android recording): the input must not take focus by itself
 * (after an answer, a vote, a chip or a send), the keyboard closes after a send, the input's focus shows on its pill
 * instead of an orange ring over the send button, and a drag down on the handle or header closes the sheet.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DRAG_CLOSE_PX, dragCloses, dragOffset, restingFocus } from '../src/assistant/sheet-gestures';

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');
const panel = src('components/assistant/assistant-panel.tsx');
const launcher = src('components/assistant/assistant-launcher.tsx');
const css = src('app/[locale]/globals.css');

describe('restingFocus (no autofocus into the input on touch)', () => {
  it('touch: never moves focus into the input', () => {
    for (const sent of [true, false])
      for (const active of ['input', 'log', 'other'] as const)
        expect(restingFocus({ touch: true, sent, active })).not.toBe('input');
  });
  it('touch: a send leaves the input so the keyboard closes', () => {
    expect(restingFocus({ touch: true, sent: true, active: 'input' })).toBe('log');
    expect(restingFocus({ touch: true, sent: true, active: 'other' })).toBe('log');
  });
  it('touch: an answer arriving keeps a field the person tapped, and the log where it is', () => {
    expect(restingFocus({ touch: true, sent: false, active: 'input' })).toBe('keep');
    expect(restingFocus({ touch: true, sent: false, active: 'log' })).toBe('keep');
    // A vote or retry button that disappears hands focus to the log, not the input.
    expect(restingFocus({ touch: true, sent: false, active: 'other' })).toBe('log');
  });
  it('mouse and keyboard keep the input for fast follow-up typing', () => {
    expect(restingFocus({ touch: false, sent: true, active: 'input' })).toBe('keep');
    expect(restingFocus({ touch: false, sent: false, active: 'other' })).toBe('input');
  });
});

describe('panel wiring', () => {
  it('focuses the input only through keepFocus and the desktop open effect', () => {
    const calls = [...panel.matchAll(/inputRef\.current\)?\?\.focus\(/g)];
    expect(calls).toHaveLength(2);
    expect(panel).toMatch(/if \(to === 'input'\) inputRef\.current\?\.focus\(\);/);
    expect(panel).toMatch(
      /if \(isPhone\(\) \|\| touch\(\)\) restOnLog\(\);\s*else inputRef\.current\?\.focus/,
    );
    expect(panel).toContain("const COARSE = '(pointer: coarse)';");
    // Votes go through keepFocus too (a thumbs-up tap opened the keyboard before).
    expect(panel).toMatch(/function vote[\s\S]*?keepFocus\(false\);\s*\}/);
    expect(panel).toMatch(/keepFocus\(true\);/);
  });
  it('the launcher on every page does not import the gesture rules (lazy panel only)', () => {
    expect(launcher).not.toContain('sheet-gestures');
  });
});

describe('input focus shows on the pill, never over the send button', () => {
  it('drops the outline on the input and darkens the pill border inside it', () => {
    expect(css).toMatch(/html #assistant-input:focus-visible \{\s*outline-style: none !important;\s*\}/);
    const at = css.indexOf('.assistant-field:has(#assistant-input:focus-visible) {');
    expect(at).toBeGreaterThan(-1);
    const body = css.slice(at, css.indexOf('}', at));
    expect(body).toContain('border-color: var(--color-ink)');
    expect(body).toMatch(/box-shadow: inset /);
    expect(body).not.toContain('--color-focus');
    expect(panel).toMatch(/data-focus-host\s+className="assistant-field /);
  });
});

describe('no ring moved onto the conversation log', () => {
  it('a log rested by script on touch has no ring until a key press or blur', () => {
    expect(panel).toMatch(/if \(touch\(\)\) list\.dataset\.restFocus = '';/);
    expect(panel.match(/delete e\.currentTarget\.dataset\.restFocus;/g)).toHaveLength(2);
    expect(css).toMatch(/html \[data-rest-focus\]:focus-visible \{\s*outline-style: none !important;\s*\}/);
  });
});

describe('drag down to close (phones)', () => {
  it('closes past the threshold, springs back under it', () => {
    expect(DRAG_CLOSE_PX).toBe(80);
    expect(dragCloses(81, 1000)).toBe(true);
    expect(dragCloses(79, 1000)).toBe(false);
    expect(dragCloses(0, 10)).toBe(false);
  });
  it('a fast flick closes early; a slow short drag does not', () => {
    expect(dragCloses(40, 60)).toBe(true);
    expect(dragCloses(40, 400)).toBe(false);
    expect(dragCloses(20, 10)).toBe(false);
    expect(dragCloses(-50, 10)).toBe(false);
  });
  it('follows the finger downwards only', () => {
    expect(dragOffset(-30)).toBe(0);
    expect(dragOffset(42)).toBe(42);
  });
  it('a visible grab handle and the header carry the drag; the close button stays', () => {
    expect(panel).toContain('className="assistant-grab"');
    expect(panel.match(/onPointerDown=\{startDrag\}/g)).toHaveLength(2);
    expect(panel).toMatch(/aria-label=\{copy\.close\}/);
  });
});
