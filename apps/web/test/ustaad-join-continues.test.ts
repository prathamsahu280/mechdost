import { describe, expect, it, vi } from 'vitest';
import { USTAAD_JOIN_NEEDED } from '@mechdost/shared/ustaad/visitor';
import { authed } from '@/lib/ustaad/staff-reader';
import { answerJoin, joinSheetHost } from '@/lib/ustaad/visitor-state';

const sent: unknown[] = [];
let joined = false;
vi.mock('@/lib/orders-api', () => ({
  authedBytes: vi.fn(),
  authed: (_locale: string, path: string, _schema: unknown, init: unknown) => {
    sent.push([path, init]);
    return Promise.resolve(
      joined ? { ok: true, data: null } : { ok: false, status: 403, code: USTAAD_JOIN_NEEDED },
    );
  },
}));

const schema = { parse: (v: unknown) => v } as unknown as Parameters<typeof authed>[2];
const init = { method: 'POST', body: { body: 'typed words', idemKey: 'k1' } } as const;
const comment = () => authed('en', '/ustaad/posts/p1/comments', schema, init);

describe('the action goes on after joining (spec 23 § 4a-quinquies)', () => {
  it('sends the same call again, with what was typed, once the person joined', async () => {
    const leave = joinSheetHost();
    const call = comment();
    await vi.waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    joined = true;
    answerJoin(true);
    await expect(call).resolves.toMatchObject({ ok: true });
    expect(sent).toEqual([
      ['/ustaad/posts/p1/comments', init],
      ['/ustaad/posts/p1/comments', init],
    ]);
    leave();
  });

  it('closing the sheet sends nothing more', async () => {
    joined = false;
    sent.length = 0;
    const leave = joinSheetHost();
    const call = comment();
    await vi.waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    answerJoin(false);
    await expect(call).resolves.toMatchObject({ ok: false, code: USTAAD_JOIN_NEEDED });
    expect(sent).toHaveLength(1);
    leave();
  });
});
