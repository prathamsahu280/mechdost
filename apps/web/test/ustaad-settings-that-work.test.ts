import { describe, expect, it } from 'vitest';
import type { ChoicesView } from '@mechdost/shared/ustaad/dto/members';
import type { LearnResourceView, LearnView } from '@mechdost/shared/ustaad/dto/qa';
import { canAskFrom } from '../src/lib/ustaad/ask-switch';
import { deviceSaverChoice, forgetDeviceSaver, saveDataSaver } from '../src/lib/ustaad/data-saver';
import { withLessonProgress } from '../src/lib/ustaad/learn-continue';
import { questionChip } from '../src/lib/ustaad/qa-view';

/** Admin settings that did nothing before 2026-12-24, as the member's screens read them. */
describe('the question switch', () => {
  it('only a clear "no" from the API hides asking (an older API or a failed read keeps it)', () => {
    expect(canAskFrom({ canAsk: false })).toBe(false);
    expect(canAskFrom({ canAsk: true })).toBe(true);
    expect(canAskFrom({})).toBe(true);
    expect(canAskFrom(null)).toBe(true);
  });
});

describe('the chip of a closed question', () => {
  it('says closed, with its answers; never "no answer yet"', () => {
    expect(questionChip({ status: 'closed', answers: 0 })).toEqual({ key: 'closed', n: 0 });
    expect(questionChip({ status: 'closed', answers: 3 })).toEqual({ key: 'closed', n: 3 });
    expect(questionChip({ status: 'open', answers: 0 })).toEqual({ key: 'new' });
    expect(questionChip({ status: 'solved', answers: 3 })).toEqual({ key: 'solved' });
  });
});

describe('data saver: the choice lives with the member, not on the phone', () => {
  const store = (value: string | null) => {
    const m = new Map<string, string>(value === null ? [] : [['mechdost-ustaad-data-saver', value]]);
    return {
      getItem: (k: string) => m.get(k) ?? null,
      removeItem: (k: string) => void m.delete(k),
      size: () => m.size,
    };
  };
  const choices = (version: number, dataSaver = true) => ({ version, dataSaver }) as ChoicesView;

  it('a choice made on this phone before the change is read once and then forgotten', () => {
    const s = store('off');
    expect(deviceSaverChoice(() => s)).toBe(false);
    forgetDeviceSaver(() => s);
    expect(s.size()).toBe(0);
    expect(deviceSaverChoice(() => s)).toBeNull();
    expect(deviceSaverChoice(() => store('on'))).toBe(true);
    expect(deviceSaverChoice(() => store('nonsense'))).toBeNull();
  });

  it('blocked storage (private window) means no earlier choice', () => {
    const blocked = () => {
      throw new Error('SecurityError');
    };
    expect(deviceSaverChoice(blocked)).toBeNull();
    expect(() => {
      forgetDeviceSaver(blocked);
    }).not.toThrow();
  });

  it('saves with the version just read, and once more when another screen saved in between', async () => {
    const sent: unknown[] = [];
    let version = 4;
    const client = {
      choices: () => Promise.resolve({ ok: true as const, data: choices(version) }),
      saveChoices: (body: unknown) => {
        sent.push(body);
        if (sent.length === 1) {
          version = 5;
          return Promise.resolve({ ok: false as const, status: 409, code: 'STALE_MEMBER' });
        }
        return Promise.resolve({ ok: true as const, data: choices(6, false) });
      },
    };
    expect(await saveDataSaver(client, false)).toEqual({ ok: true });
    expect(sent).toEqual([
      { dataSaver: false, expectedVersion: 4 },
      { dataSaver: false, expectedVersion: 5 },
    ]);
  });

  it('a refused save says so, so the switch can go back', async () => {
    const client = {
      choices: () => Promise.resolve({ ok: true as const, data: choices(1) }),
      saveChoices: () => Promise.resolve({ ok: false as const, status: 0, code: 'NETWORK' }),
    };
    expect(await saveDataSaver(client, false)).toEqual({ ok: false, code: 'NETWORK' });
  });
});

describe('Learn: progress on a lesson', () => {
  it('changes that lesson only; my data saver choice stays in the answer', () => {
    const lesson = (id: string) => ({ id, watchedSeconds: 0, completed: false }) as LearnResourceView;
    const view: LearnView = {
      courses: [
        { id: 'c', code: 'start', titleEn: 'Start', titleHi: 'शुरू', resources: [lesson('a'), lesson('b')] },
      ],
      loose: [lesson('x')],
      dataSaver: false,
    };
    const next = withLessonProgress(view, 'b', { watchedSeconds: 9, completed: true });
    expect(next.dataSaver).toBe(false);
    expect(next.courses[0]?.resources.map((r) => r.completed)).toEqual([false, true]);
    expect(next.loose.map((r) => r.completed)).toEqual([false]);
    expect(withLessonProgress(view, 'x', { watchedSeconds: 9, completed: true }).loose[0]?.completed).toBe(
      true,
    );
  });
});
