import { describe, expect, it } from 'vitest';
import * as s from '@mechdost/db/schema';
import { createReadingCollector } from '../src/ops/readings';
import { buildApp } from './helpers';

/**
 * False alarm of 2026-12-16: the alert said 103 % of the day's AI budget when 31 paise of ₹300 were spent. Costs are
 * stored in micro-paise (1 paisa = 1,000,000) and the cap was multiplied by 1,000 only.
 */
const PAISE = 1_000_000;
const RUPEE = 100 * PAISE;

async function reading(...costs: number[]) {
  const { db } = await buildApp();
  for (const costMicroPaise of costs)
    await db.insert(s.aiUsageEvents).values({
      feature: 'assistant',
      model: 'test-model',
      inputTokens: 1,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 1,
      costMicroPaise,
    });
  const collect = createReadingCollector({
    db: db as never,
    diskPath: '.',
    outboxChannels: [],
    sweepInFlightMs: () => 0,
    whatsapp: null,
    tlsHosts: [],
  });
  const rows = await collect(new Date());
  return rows.find((r) => r.code === 'ai_assistant_cap_pct')?.value;
}

describe('the "Assistant AI spend today" alert compares like with like', () => {
  // One database per test file, so the day's spend adds up from line to line.
  it('31 paise of the ₹300 budget is about 0 %, not 103 %; ₹150 is 50 %; ₹300 is 100 %', async () => {
    expect(await reading(31 * PAISE)).toBeCloseTo(0.1, 1);
    expect(await reading(150 * RUPEE - 31 * PAISE)).toBe(50);
    expect(await reading(100 * RUPEE, 50 * RUPEE)).toBe(100);
  });
});
