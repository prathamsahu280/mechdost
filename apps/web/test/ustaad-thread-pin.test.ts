import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { keyboardLift } from '../src/lib/use-keyboard-lift';
import { isNearBottom, shouldPinToBottom } from '../src/components/ustaad/messages/view';

const src = (p: string) => readFileSync(resolve(__dirname, '../src', p), 'utf8');
const json = (l: 'en' | 'hi') =>
  JSON.parse(readFileSync(resolve(__dirname, `../../../packages/shared/src/i18n/${l}.json`), 'utf8')) as {
    ustaad: { messages: Record<string, string> };
  };

describe('thread scroll pin (founder video 2026-12-01)', () => {
  it('is pinned at the bottom and within the slack, not when scrolled up', () => {
    expect(isNearBottom({ scrollY: 1200, innerHeight: 800, docHeight: 2000 })).toBe(true);
    expect(isNearBottom({ scrollY: 1150, innerHeight: 800, docHeight: 2000 })).toBe(true);
    expect(isNearBottom({ scrollY: 0, innerHeight: 800, docHeight: 2000 })).toBe(false);
    expect(isNearBottom({ scrollY: 0, innerHeight: 800, docHeight: 700 })).toBe(true);
  });
  it('scrolls on first load and while pinned, never when the person scrolled up', () => {
    expect(shouldPinToBottom({ firstLoad: true, wasPinned: false })).toBe(true);
    expect(shouldPinToBottom({ firstLoad: false, wasPinned: true })).toBe(true);
    expect(shouldPinToBottom({ firstLoad: false, wasPinned: false })).toBe(false);
  });
  it('re-pins after a skeleton and follows late media (source guard)', () => {
    const s = src('components/ustaad/messages/thread-view.tsx');
    expect(s).toContain('scrolled.current = false');
    expect(s).toContain('new ResizeObserver');
    expect(s).toContain('shouldPinToBottom');
  });
});

describe('composer sits on the real bottom', () => {
  it('lifts 0 with the keyboard closed, also when the toolbar hides', () => {
    expect(keyboardLift({ innerHeight: 800, visualViewport: { height: 800, offsetTop: 0 } })?.kb).toBe(0);
    expect(keyboardLift({ innerHeight: 860, visualViewport: { height: 860, offsetTop: 0 } })?.kb).toBe(0);
    expect(keyboardLift({ innerHeight: 800, visualViewport: { height: 500, offsetTop: 0 } })?.kb).toBe(300);
  });
  it('the thread cancels the page bottom padding and reserves no dock height (source guard)', () => {
    const s = src('components/ustaad/messages/thread-view.tsx');
    expect(s).toContain('-mb-8');
    expect(s).toContain('nav:-mb-14');
    expect(s).not.toContain('100dvh-56px-64px');
  });
});

describe('New chat and the voice pill', () => {
  it('the list has one New chat link to Discover, en + hi', () => {
    const s = src('components/ustaad/messages/thread-list.tsx');
    expect(s).toContain("t('newChat')");
    expect(s).toContain('ustaad_messages_new_chat');
    expect(json('en').ustaad.messages.newChat).toBe('New chat');
    expect(json('hi').ustaad.messages.newChat).not.toBe('');
  });
  it('the pill keeps one width and Listen its own row (source guard)', () => {
    const v = src('components/ustaad/media/voice-note.tsx');
    expect(v).toContain("[grid-area:1/1] ${playing ? '' : 'invisible'}");
    const q = src('components/ustaad/qa/question-thread.tsx');
    expect(q).toContain('mt-4 grid justify-items-start gap-2');
    expect(src('components/ustaad/media/listen-button.tsx')).toContain('[grid-area:1/1]');
  });
});
