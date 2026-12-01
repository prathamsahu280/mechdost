import type Anthropic from '@anthropic-ai/sdk';
import type { AssistantCard, AssistantTool } from '@mechdost/shared/assistant';
import type { AiMeter } from '../ai-usage/meter';
import type { AssistantModel } from './provider';
import { ASSISTANT_TOOL_DEFS, runTool, type AssistantData, type ToolContext } from './tools';

/** Output ceiling per call (2–4 sentences plus low-effort thinking); a cut-off reply hands off instead. */
export const ASSISTANT_MAX_TOKENS = 400;
/** Tool rounds per message; the call after the last round may not use tools, so a reply always ends in text. */
export const ASSISTANT_TOOL_ROUNDS = 2;

export interface EngineResult {
  outcome: 'answer' | 'refused' | 'truncated';
  text: string;
  model: string;
  tools: AssistantTool[];
  cards: AssistantCard[];
  liveData: boolean;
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
  },
): Promise<EngineResult> {
  const messages = [...input.messages];
  const tools: AssistantTool[] = [];
  const cards: AssistantCard[] = [];
  let liveData = false;
  let cost = 0;
  let lastModel = model.model;
  for (let round = 0; ; round++) {
    const reply = await model.create({
      system: input.system,
      messages,
      tools: ASSISTANT_TOOL_DEFS,
      toolChoice: round < ASSISTANT_TOOL_ROUNDS ? 'auto' : 'none',
      maxTokens: ASSISTANT_MAX_TOKENS,
    });
    lastModel = reply.model;
    cost += meter('assistant', reply.model, reply.usage);
    const text = reply.blocks
      .flatMap((b) => (b.type === 'text' ? [b.text] : []))
      .join('\n')
      .trim();
    const done = (outcome: EngineResult['outcome']): EngineResult => ({
      outcome,
      text,
      model: lastModel,
      tools,
      cards: cards.slice(0, 5),
      liveData,
      costMicroPaise: cost,
    });
    if (reply.stopReason === 'refusal') return done('refused');
    if (reply.stopReason === 'max_tokens') return done('truncated');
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
