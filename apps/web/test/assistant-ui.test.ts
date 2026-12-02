/**
 * "Ask MechDost" chat sheet, design 2026-12-02 (founder: "the chatbot's UI is dogshit, in desktop mode at least …
 * smooth asf animation and better design"). Source guards for the rules the browser checks cannot pin cheaply: the
 * sheet stands above the privacy banner instead of under or over it, motion is transform/opacity only and stops under
 * reduced motion, the closed panel always ends `hidden`, the keyboard-aware code stays in the lazy chunk, and the
 * starter questions are controls outside the live log.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');
const panel = src('components/assistant/assistant-panel.tsx');
const launcher = src('components/assistant/assistant-launcher.tsx');
const css = src('app/[locale]/globals.css');

/** Body of the first CSS rule whose selector is exactly `selector` (within the file or a media block). */
function rule(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `${selector} exists`).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf('}', at));
}

describe('assistant sheet layout', () => {
  it('is one class of geometry in CSS (bottom-right sheet; a bottom sheet of about 78 % on phones)', () => {
    expect(panel).toContain('assistant-sheet fixed z-[55]');
    const sheet = rule('.assistant-sheet');
    expect(sheet).toMatch(/width:\s*min\(408px, calc\(100vw - 2rem\)\)/);
    expect(sheet).toMatch(/height:\s*min\(680px,/);
    expect(sheet).toMatch(/max-height:\s*calc\(100dvh - var\(--as-bottom\)/);
    // Founder 2026-12-02: "you don't need to make the chatbot full screen". Phones: 78 % of the screen, standing on the
    // keyboard (--as-kb) and growing to the visible area above it (--as-vvh) so the input is never covered.
    const phone = /@media \(max-width: 639\.98px\) \{\s*\.assistant-sheet \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(phone).toMatch(/bottom:\s*var\(--as-kb, 0px\)/);
    expect(phone).toMatch(/height:\s*min\(78dvh, calc\(var\(--as-vvh, 100dvh\) - var\(--as-gap\)\)\)/);
    expect(phone).toMatch(/border-radius:\s*var\(--radius-dialog\) var\(--radius-dialog\) 0 0/);
    expect(panel).toMatch(/innerHeight - vv\.height - vv\.offsetTop/);
  });

  it('phones: the page is dimmed but visible behind; a tap on it or a drag down on the handle closes', () => {
    expect(panel).toMatch(/data-assistant-backdrop[\s\S]{0,300}onClick=\{close\}/);
    expect(panel).toMatch(/className="assistant-backdrop fixed inset-0 z-\[54\] bg-navy\/55 sm:hidden"/);
    expect(panel).toContain('className="assistant-grab"');
    expect(panel).toMatch(/onPointerDown=\{startDrag\}/);
    expect(panel).toMatch(
      /if \(e\.type !== 'pointercancel' && dragCloses\(dy, ms\)\) \{[\s\S]{0,120}close\(\);/,
    );
    // A dragged sheet leaves from where it was let go; the dim fade is cancelled by the next open.
    expect(panel).toContain("const from = el.style.transform || 'none';");
    expect(panel).toContain('motion.current = dim ? [out, dim] : [out];');
    // The backdrop stays tappable: it is not made inert with the rest of the page.
    expect(panel).toMatch(/return inertOutside\(el, backdropRef\.current\);/);
  });

  it('stands on top of the open privacy banner instead of covering it (both widths)', () => {
    const lifts = [...css.matchAll(/html\[data-consent-open\] \.assistant-sheet \{([^}]*)\}/g)].map(
      (m) => m[1] ?? '',
    );
    expect(lifts).toHaveLength(2);
    for (const body of lifts) expect(body).toMatch(/--as-bottom:[^;]*var\(--consent-h/);
  });

  it('starts below the header row (announcement bar + header) on wide screens', () => {
    expect(css).toMatch(/--as-top: 124px/);
  });
});

describe('assistant motion', () => {
  it('animates only transform and opacity', () => {
    const keyframes = [...panel.matchAll(/\{ (?:transform|opacity)[^}]*\}/g)].map((m) => m[0]);
    expect(keyframes.length).toBeGreaterThan(3);
    for (const k of keyframes) expect(k).not.toMatch(/\b(width|height|top|left|bottom|right|margin)\s*:/);
    for (const name of ['assistant-rise', 'assistant-dot']) {
      const at = css.indexOf(`@keyframes ${name}`);
      const body = css.slice(at, css.indexOf('\n}', at));
      expect(body).not.toMatch(/\b(width|height|top|left|margin)\s*:/);
    }
  });

  it('stops under reduced motion', () => {
    expect(panel).toMatch(/reducedMotion\(\) \|\| typeof el\.animate !== 'function' \? \[\] : enter\(el\)/);
    expect(panel).toMatch(
      /if \(!el \|\| reducedMotion\(\) \|\| typeof el\.animate !== 'function'\) \{\s*onClose\(\);/,
    );
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: no-preference\) \{\s*\.assistant-rise \{[^}]*\}\s*\.assistant-dot \{/,
    );
  });

  it('always ends hidden: the exit keeps its last frame and hands over to `hidden` when it finishes', () => {
    expect(panel).toContain("fill: 'forwards'");
    expect(panel).toMatch(
      /out\.finished\.then\(onClose, \(\) => \{\s*closing\.current = false;\s*el\.inert = false;/,
    );
    expect(panel).toContain('hidden={!open}');
    // Every close path goes through the animated close (Esc, the close button, a followed link or card).
    expect(panel).not.toMatch(/onClick=\{onClose\}|onClose\(\);\s*\}\}\s*className/);
    expect(panel).toContain(
      "if (e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing) return;",
    );
  });
});

describe('assistant code stays out of the first load', () => {
  it('the keyboard (visualViewport) and motion code live in the lazy panel only', () => {
    expect(panel).toContain('window.visualViewport');
    expect(launcher).not.toMatch(/visualViewport|\.animate\(/);
  });

  it('the launcher preloads the panel chunk by dynamic import, never a static import', () => {
    expect(launcher).toMatch(/const preload = \(\) => void import\('\.\/assistant-panel'\)/);
    expect(launcher).toMatch(/onPointerEnter=\{preload\}/);
    expect(launcher).not.toMatch(/^import [^;]*from '\.\/assistant-panel'/m);
  });
});

describe('assistant dialog semantics (accessibility review 2026-12-02)', () => {
  it('is modal on phones, where it covers the page: aria-modal and the page behind made inert', () => {
    expect(panel).toContain("aria-modal={phone ? 'true' : 'false'}");
    expect(panel).toMatch(
      /if \(!open \|\| !phone \|\| !el\) return;\s*return inertOutside\(el, backdropRef\.current\);/,
    );
  });

  it('a closing panel is inert, Esc is consumed (not also a page-panel Cancel) and ignores IME composition', () => {
    expect(panel).toMatch(/closing\.current = true;[\s\S]{0,120}el\.inert = true;/);
    expect(panel).toMatch(/e\.nativeEvent\.isComposing\) return;\s*e\.preventDefault\(\);\s*close\(\);/);
  });

  it('the log has its own name and the dialog is described by its subtitle', () => {
    expect(panel).toContain('aria-label={copy.conversationLabel}');
    expect(panel).toContain('aria-describedby="assistant-subtitle"');
    expect(en.assistant.conversationLabel).toBe('Conversation');
    expect(hi.assistant.conversationLabel).toBe('बातचीत');
  });
});

describe('assistant controls', () => {
  it('starter questions sit outside the live log and fill the empty panel; chips return only after the built-in "try a suggestion" answer', () => {
    const log = panel.indexOf('role="log"');
    const logEnd = panel.indexOf('</ol>', log);
    const starters = panel.indexOf('aria-label={copy.suggestionsLabel}');
    expect(starters).toBeGreaterThan(logEnd);
    expect(panel).toMatch(/last\.intent === 'fallback' &&\s*last\.reply\?\.source === 'static'/);
  });

  it('the input is 16 px on phones (iOS zooms into smaller fields) and keeps a 44 px send button', () => {
    expect(panel).toMatch(/text-base text-ink placeholder:text-muted sm:text-sm/);
    expect(panel).toMatch(/type="submit"[\s\S]{0,200}size-11 shrink-0/);
    // Side by side in the pill, never on top of the field (state audit P0 overlap, 2026-12-02).
    expect(panel).not.toMatch(/type="submit"[\s\S]{0,200}absolute/);
    expect(panel).toMatch(/className="h-11 min-w-0 flex-1 rounded-pill/);
  });

  it('the header subtitle is short enough for one line in both languages (no hard-coded copy)', () => {
    expect(en.assistant.subtitle.length).toBeLessThanOrEqual(45);
    expect(hi.assistant.subtitle.length).toBeLessThanOrEqual(55);
    expect(panel).toContain('{copy.subtitle}');
  });
});
