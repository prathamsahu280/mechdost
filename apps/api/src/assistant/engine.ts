import type Anthropic from '@anthropic-ai/sdk';
import type { AssistantCard, AssistantTool, ReplyStyle } from '@mechdost/shared/assistant';
import type { AiMeter } from '../ai-usage/meter';
import type { AssistantModel } from './provider';
import { ASSISTANT_TOOL_DEFS, runTool, type AssistantData, type ToolContext } from './tools';

/**
 * Output ceiling per call in English. Haiku 5.5 thinks (adaptive, on by default, even at effort `low`) and thinking
 * tokens count against `max_tokens`: 400 was spent before the first word of the answer (live 2026-12-09, WhatsApp:
 * "just tell me how i can get hp lubricants" ended `max_tokens` with no text). The ceiling is only a cap: a two-sentence
 * answer is billed for the ~100 tokens it uses, and the daily ₹ cap and cost meter are unchanged.
 */
export const ASSISTANT_MAX_TOKENS = 1200;

/**
 * The same answer length in each reply style: Devanagari costs ~2.5× the tokens of English for one sentence and
 * Hinglish a little more than English (live 2026-12-02: a Hindi battery answer was cut at 400 and handed off).
 */
export function assistantMaxTokens(style: ReplyStyle): number {
  return style === 'hi' ? 2400 : style === 'hinglish' ? 1500 : ASSISTANT_MAX_TOKENS;
}

/** A cut-off answer up to its last whole sentence (। . ! ?), or '' when none survived. */
export function trimToSentence(text: string): string {
  const m = /^[\s\S]*[।.!?](?=\s|$)/u.exec(text.trim());
  return m ? m[0].trim() : '';
}
/** Tool rounds per message; the call after the last round may not use tools, so a reply always ends in text. */
export const ASSISTANT_TOOL_ROUNDS = 2;

export interface EngineResult {
  outcome: 'answer' | 'refused' | 'truncated';
  text: string;
  model: string;
  tools: AssistantTool[];
  cards: AssistantCard[];
  liveData: boolean;
  /** A search answered from the exact part number or SKU lookup. */
  exact: boolean;
  /** The days range of a product shown that we order in (sell on order), else null. */
  onOrder: { min: number; max: number } | null;
  costMicroPaise: number;
}

/**
 * The tool-use loop (claude-api skill, manual loop): call; if the model asked for tools, run every `tool_use` block,
 * return all results in one user message, call again; at most `ASSISTANT_TOOL_ROUNDS` rounds. Every reply is metered
 * (feature `assistant`) as soon as it arrives, whatever happens next.
 */
export async function runAssistant(
  model: AssistantModel,
  meter: AiMeter,
  input: {
    system: string;
    messages: Anthropic.MessageParam[];
    data: AssistantData;
    ctx: ToolContext;
    /** Output ceiling for this reply style (`assistantMaxTokens`); English by default. */
    maxTokens?: number;
  },
): Promise<EngineResult> {
  const messages = [...input.messages];
  const tools: AssistantTool[] = [];
  const cards: AssistantCard[] = [];
  let liveData = false;
  let exact = false;
  let onOrder: { min: number; max: number } | null = null;
  let cost = 0;
  let lastModel = model.model;
  for (let round = 0; ; round++) {
    const reply = await model.create({
      system: input.system,
      messages,
      tools: ASSISTANT_TOOL_DEFS,
      toolChoice: round < ASSISTANT_TOOL_ROUNDS ? 'auto' : 'none',
      maxTokens: input.maxTokens ?? ASSISTANT_MAX_TOKENS,
    });
    lastModel = reply.model;
    cost += meter('assistant', reply.model, reply.usage);
    const text = reply.blocks
      .flatMap((b) => (b.type === 'text' ? [b.text] : []))
      .join('\n')
      .trim();
    const done = (outcome: EngineResult['outcome'], answer = text): EngineResult => ({
      outcome,
      text: answer,
      model: lastModel,
      tools,
      cards: cards.slice(0, 5),
      liveData,
      exact,
      onOrder,
      costMicroPaise: cost,
    });
    if (reply.stopReason === 'refusal') return done('refused');
    if (reply.stopReason === 'max_tokens') {
      // Keep what is whole: a trimmed answer with its product cards beats a hand-off.
      const kept = trimToSentence(text);
      return kept ? done('answer', kept) : done('truncated');
    }
    const calls = reply.blocks.filter((b) => b.type === 'tool_use');
    if (reply.stopReason !== 'tool_use' || calls.length === 0 || round >= ASSISTANT_TOOL_ROUNDS)
      return text ? done('answer') : done('truncated');
    const results = await Promise.all(
      calls.map(async (call) => {
        try {
          const r = await runTool(input.data, call.name, call.input, input.ctx);
          if (r.tool && !tools.includes(r.tool)) tools.push(r.tool);
          cards.push(...r.cards);
          liveData ||= r.liveData;
          exact ||= r.exact ?? false;
          if (r.onOrder)
            onOrder = onOrder
              ? { min: Math.min(onOrder.min, r.onOrder.min), max: Math.max(onOrder.max, r.onOrder.max) }
              : r.onOrder;
          return { type: 'tool_result' as const, tool_use_id: call.id, content: r.content };
        } catch {
          return {
            type: 'tool_result' as const,
            tool_use_id: call.id,
            content: 'lookup_failed',
            is_error: true,
          };
        }
      }),
    );
    messages.push({ role: 'assistant', content: reply.content }, { role: 'user', content: results });
  }
}
