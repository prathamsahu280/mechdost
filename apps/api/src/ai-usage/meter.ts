import { insertAiUsage, type AiUsageRow, type Tx } from '@mechdost/db/repo';

import { aiCostMicroPaise, tokensFromAnthropicUsage, type AiFeature } from '@mechdost/shared/ai-usage';
import { BufferedWriter } from './buffered-writer';

/**
 * The one shared recorder for every model call in the product (founder 2026-12-01: admin sees daily, weekly and
 * monthly AI cost). Each call site passes the provider's `usage` object; the meter prices it and queues one
 * `ai_usage_events` row (no user, no text). Returns the cost in micro-paise so callers can settle their budgets.
 */
export type AiMeter = (
  feature: AiFeature,
  model: string,
  usage: Parameters<typeof tokensFromAnthropicUsage>[0],
) => number;

/** A meter that only prices (tests, scripts without a database). */
export const pricingOnlyMeter: AiMeter = (_feature, model, usage) =>
  aiCostMicroPaise(model, tokensFromAnthropicUsage(usage));

export function createAiMeter(db: Tx): { meter: AiMeter; writer: BufferedWriter<AiUsageRow> } {
  const writer = new BufferedWriter<AiUsageRow>('ai_usage', (rows) => insertAiUsage(db, rows));
  const meter: AiMeter = (feature, model, usage) => {
    const tokens = tokensFromAnthropicUsage(usage);
    const costMicroPaise = aiCostMicroPaise(model, tokens);
    writer.push({ feature, model, ...tokens, costMicroPaise, createdAt: new Date() });
    return costMicroPaise;
  };
  return { meter, writer };
}
