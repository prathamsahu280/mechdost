import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { barBox } from '../src/components/ustaad/messages/composer-bar';

const src = (p: string) => readFileSync(resolve(__dirname, '../src', p), 'utf8');
const css = src('app/[locale]/globals.css');

/**
 * Founder, 2026-12-01: "in the messages ... i can still scroll the type a message, photo, voice up". The composer was
 * `sticky` inside the scrolling page, so the page (and the bar) could be dragged. It is now `fixed` to the bottom of
 * the visible area, and the thread reserves its real height.
 */
describe('composer bar geometry', () => {
  it('spans the whole phone width when the column fills it', () => {
    expect(barBox({ left: 16, width: 358 }, 390)).toEqual({ left: 0, width: 390 });
    expect(barBox({ left: 24, width: 720 }, 768)).toEqual({ left: 0, width: 768 });
  });
  it('lines up with the thread column on a wide screen (column plus its gutter)', () => {
    expect(barBox({ left: 400, width: 672 }, 1440)).toEqual({ left: 376, width: 720 });
  });
  it('never leaves the screen', () => {
    expect(barBox({ left: -10, width: 2000 }, 390)).toEqual({ left: 0, width: 390 });
  });
});

describe('composer bar is fixed, not sticky (source guard)', () => {
  const view = src('components/ustaad/messages/thread-view.tsx');
  const bar = src('components/ustaad/messages/composer-bar.tsx');
  it('is position fixed, above the thread, opaque, lifted by the keyboard', () => {
    expect(bar).toContain('fixed');
    expect(bar).not.toContain('sticky');
    expect(bar).toContain('bg-surface-raised');
    expect(bar).toContain('border-t');
    expect(bar).toContain('env(safe-area-inset-bottom)');
    expect(bar).toContain('useKeyboardLift');
    expect(bar).toContain('new ResizeObserver');
    expect(bar).toContain('--composer-h');
  });
  it('the thread no longer has a sticky footer and keeps room for the bar', () => {
    expect(view).not.toContain('sticky bottom-0');
    expect(view).toContain('<ComposerBar>');
    expect(view).toContain('pb-[var(--composer-h');
  });
  it('the page cannot be pulled down into a refresh while a thread is open', () => {
    const rule = /html:has\(\[data-ustaad-thread\]\)\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('overscroll-behavior-y: contain');
  });
  it('scrolls to the real bottom (padding included) for the newest-message pin', () => {
    expect(view).toContain('document.documentElement.scrollHeight');
  });
});

describe('composer buttons (WhatsApp style, source guard)', () => {
  const c = src('components/ustaad/messages/composer.tsx');
  it('Photo and Voice/Send are round icon buttons of at least 44 px with an accessible name', () => {
    expect(c).toContain("aria-label={t('photo')}");
    expect(c).toContain("aria-label={t('voice')}");
    expect(c).toContain("aria-label={t('send')}");
    expect(c).toContain('size-12');
    expect(c).not.toContain('flex-col gap-0.5');
  });
  it('the primary button keeps one slot: mic when empty, send when typed', () => {
    expect(c).toContain('data-track="ustaad_message_voice_open"');
    expect(c).toContain('data-track="ustaad_message_text_send"');
  });
  it('the photo picker still opens inside the tap', () => {
    expect(c).toContain('photoInput.current?.click()');
  });
  it('uses no white icon on a status colour', () => {
    expect(c).not.toMatch(/bg-(success|ink)[^"]*text-white/);
  });
});
