import { describe, expect, it, afterEach, vi } from 'vitest';
import {
  answerJoin,
  joinSheetHost,
  opensJoinSheet,
  PROMPT_AFTER_SECONDS,
  requestJoin,
  visitorCanSee,
  watchReading,
} from '@/lib/ustaad/visitor-state';

describe('the visitor view on the web (founder 2026-12-26)', () => {
  it('a tap on a member action opens the sheet; reads and the screens own writes do not', () => {
    for (const path of ['/ustaad/posts', '/ustaad/posts/x/like', '/ustaad/posts/x/comments', '/ustaad/media'])
      expect([path, opensJoinSheet('POST', path)]).toEqual([path, true]);
    expect(opensJoinSheet('PUT', '/ustaad/tags/engine/follow')).toBe(true);
    expect(opensJoinSheet('GET', '/ustaad/me/posts')).toBe(false);
    expect(opensJoinSheet('POST', '/ustaad/stories/x/view')).toBe(false);
    expect(opensJoinSheet('PUT', '/ustaad/onboarding')).toBe(false);
    expect(opensJoinSheet('POST', '/me/mechanic-application')).toBe(false);
  });

  it('member-only pages are not drawn for a visitor', () => {
    for (const p of ['/ustaad', '/ustaad/ask', '/ustaad/q/Q-1', '/ustaad/p/1', '/ustaad/tags/engine'])
      expect([p, visitorCanSee(p)]).toEqual([p, true]);
    for (const p of ['/ustaad/create', '/ustaad/ask/new', '/ustaad/messages', '/ustaad/me', '/ustaad/u/x'])
      expect([p, visitorCanSee(p)]).toEqual([p, false]);
  });

  it('the sheet comes by itself after two minutes of reading', () => {
    expect(PROMPT_AFTER_SECONDS).toBe(120);
  });

  it('two actions wait for one sheet and both carry on after joining; without a host nothing opens', async () => {
    await expect(requestJoin('sheet_action')).resolves.toBe(false);
    const leave = joinSheetHost();
    const a = requestJoin('sheet_action');
    const b = requestJoin('sheet_action');
    answerJoin(true);
    await expect(Promise.all([a, b])).resolves.toEqual([true, true]);
    const c = requestJoin('sheet_action');
    leave();
    await expect(c).resolves.toBe(false);
  });
});

describe('the sheet by itself after two minutes of reading', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts only visible seconds, waits for an open dialog, and comes once', () => {
    vi.useFakeTimers();
    let visible = true;
    let busy = false;
    let total = 0;
    const due = vi.fn();
    const stop = watchReading({
      visible: () => visible,
      busy: () => busy,
      addSeconds: (n) => (total += n),
      due,
    });
    vi.advanceTimersByTime(100_000);
    visible = false;
    vi.advanceTimersByTime(600_000);
    expect(total).toBe(100);
    visible = true;
    busy = true;
    vi.advanceTimersByTime(40_000);
    expect(due).not.toHaveBeenCalled();
    busy = false;
    vi.advanceTimersByTime(1000);
    expect(due).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(300_000);
    expect(due).toHaveBeenCalledTimes(1);
    stop();
  });
});
