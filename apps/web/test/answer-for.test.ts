import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { answerFor, askedKey } from '../src/lib/answer-for';

/** Review 2026-12-25: "7 days" pressed, the report failed, and the date line said 7 days over the figures of 30. */
describe('a report is shown only under the question it answers', () => {
  const month = { from: '2026-11-26', to: '2026-12-25', city: null };
  const week = { from: '2026-12-19', to: '2026-12-25', city: null };
  const answer = { key: askedKey(month), data: { orders: 30 }, error: null };

  it('the answer to these days', () => {
    expect(answerFor(answer, askedKey(month))?.data).toEqual({ orders: 30 });
  });
  it('nothing under other days, another city or another step, also while the new answer is out', () => {
    expect(answerFor(answer, askedKey(week))).toBeNull();
    expect(answerFor(answer, askedKey({ ...month, city: 'RPR' }))).toBeNull();
    expect(answerFor(answer, askedKey({ ...month, granularity: 'week' }))).toBeNull();
    expect(answerFor(null, askedKey(month))).toBeNull();
  });
  it('a failure belongs to its question too: another choice does not start with an old message', () => {
    const failed = { key: askedKey(week), data: null, error: 'api_common_err_network' };
    expect(answerFor(failed, askedKey(week))?.error).toBe('api_common_err_network');
    expect(answerFor(failed, askedKey(month))).toBeNull();
  });
  it('every report of Analytics uses it', () => {
    for (const f of [
      'analytics-glance',
      'growth-api',
      'links-api',
      'whatsapp-api',
      'workshop-analytics-api',
    ]) {
      const src = readFileSync(
        join(__dirname, '..', 'src', 'components', 'portal', `admin-${f}.tsx`),
        'utf8',
      );
      expect(src, f).toMatch(/useAnswerFor</);
      expect(src, f).not.toMatch(/\bsetData\(/);
    }
  });
});
