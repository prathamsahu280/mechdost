import Anthropic from '@anthropic-ai/sdk';
import { sendToAnthropic } from '../ai-usage/anthropic-send';

/** Thrown when the provider cannot answer (network, rate limit, timeout). The route hands off instead of erroring. */
export class AssistantUnavailableError extends Error {
  constructor(
    readonly reason: 'provider_error' | 'rate_limited' | 'timeout',
    readonly upstreamStatus?: number,
  ) {
    super(reason);
    this.name = 'AssistantUnavailableError';
  }
}

/** The parts of a model reply the loop reads (the SDK's `Message`, narrowed so tests can fake it simply). */
export type ReplyBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'other'; raw: Anthropic.ContentBlock };
export interface ModelReply {
  model: string;
  stopReason: string | null;
  blocks: ReplyBlock[];
  /** The raw content, sent back unchanged as the assistant turn (thinking blocks included). */
  content: Anthropic.ContentBlockParam[];
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens?: number | null;
    cache_read_input_tokens?: number | null;
  };
}

/**
 * Provider seam (spec 18): the route and the loop see only this, so tests use a fake and never call the real API.
 * Keys live only on the server (`ANTHROPIC_API_KEY`).
 */
export interface AssistantModel {
  readonly model: string;
  create(params: {
    system: string;
    messages: Anthropic.MessageParam[];
    tools: readonly Anthropic.Tool[];
    toolChoice: 'auto' | 'none';
    maxTokens: number;
  }): Promise<ModelReply>;
}

/**
 * Anthropic adapter: Haiku by default (founder 2026-11-26/12-01: cost first), effort `low`, the system block cached
 * (tools render before it, so they are inside the same cached prefix; Haiku 5.5's minimum cacheable prefix is 512
 * tokens, ours is ~2,500). 15 s timeout and at most one resend, never of a call that may already be billed
 * (`sendToAnthropic`): a slow provider or a lost reply hands off rather than holding the request or paying twice.
 */
export function createAnthropicAssistant(opts: { apiKey: string; model: string }): AssistantModel {
  const client = new Anthropic({ apiKey: opts.apiKey, maxRetries: 0, timeout: 15_000 });
  return {
    model: opts.model,
    async create(p) {
      try {
        const sent = await sendToAnthropic(() =>
          client.messages.create({
            model: opts.model,
            max_tokens: p.maxTokens,
            output_config: { effort: 'low' },
            system: [{ type: 'text', text: p.system, cache_control: { type: 'ephemeral' } }],
            tools: [...p.tools],
            tool_choice: { type: p.toolChoice },
            messages: p.messages,
          }),
        );
        if (!sent.ok) throw sent.error;
        const r = sent.reply;
        return {
          model: r.model,
          stopReason: r.stop_reason,
          blocks: r.content.map((b): ReplyBlock =>
            b.type === 'text'
              ? { type: 'text', text: b.text }
              : b.type === 'tool_use'
                ? { type: 'tool_use', id: b.id, name: b.name, input: b.input }
                : { type: 'other', raw: b },
          ),
          content: r.content,
          usage: r.usage,
        };
      } catch (err) {
        if (err instanceof Anthropic.RateLimitError) throw new AssistantUnavailableError('rate_limited', 429);
        if (err instanceof Anthropic.APIConnectionTimeoutError)
          throw new AssistantUnavailableError('timeout');
        if (err instanceof Anthropic.APIError) {
          const status: unknown = err.status;
          throw new AssistantUnavailableError(
            'provider_error',
            typeof status === 'number' ? status : undefined,
          );
        }
        throw new AssistantUnavailableError('provider_error');
      }
    },
  };
}
