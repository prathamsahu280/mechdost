/**
 * The WhatsApp path with fakes, for the voice note and context tests: signed webhook → bridge → reply job. No test calls
 * Meta, Sarvam or Anthropic.
 */
import { createHmac } from 'node:crypto';
import { bridgeInboundWhatsApp, saveOperationalSetting, type Tx } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import type { AiMeter } from '../src/ai-usage/meter';
import type { AssistantModel, ModelReply } from '../src/assistant/provider';
import { createAssistantRuntime } from '../src/assistant/runtime';
import type { AssistantData } from '../src/assistant/tools';
import { runWhatsAppAutoReplies } from '../src/assistant/whatsapp-autoreply';
import { SpeechToTextError, type SpeechToText, type SttBilling } from '../src/garage-ai/stt';
import { PhotoDownloadError, type PhotoDownloadReason } from '../src/notify/whatsapp-media';
import { MemoryRateLimiter, type RateLimiter } from '../src/rate-limit/limiter';
import { buildApp, testDb } from './helpers';

const SECRET = 'app-secret-0123456789abcdef';
const WA_ENV = {
  WHATSAPP_ENABLED: 'on',
  WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
  WHATSAPP_ACCESS_TOKEN: 'EAAG-test-token-123456',
  WHATSAPP_APP_SECRET: SECRET,
  WHATSAPP_VERIFY_TOKEN: 'verify-token-0123456789',
};
export const VOICE_MEDIA_ID = '5544332211009988';

/**
 * An Ogg Opus file shaped like a WhatsApp voice note: an OpusHead page, an OpusTags page (vendor only) and one audio page
 * whose granule position says how long it is.
 */
export function oggNote(seconds: number, bytes = 0): Buffer {
  const page = (body: Buffer, granule: number, type: number) => {
    const head = Buffer.alloc(27);
    head.write('OggS', 0);
    head[5] = type;
    head.writeBigUInt64LE(BigInt(granule), 6);
    const laces: number[] = [];
    for (let left = body.length; left >= 0; left -= 255) laces.push(Math.min(left, 255));
    head[26] = laces.length;
    return Buffer.concat([head, Buffer.from(laces), body]);
  };
  const opusHead = Buffer.alloc(19);
  opusHead.write('OpusHead', 0);
  opusHead[8] = 1;
  opusHead[9] = 1;
  opusHead.writeUInt16LE(312, 10);
  opusHead.writeUInt32LE(16_000, 12);
  const vendor = Buffer.from('WhatsApp');
  const tags = Buffer.concat([
    Buffer.from('OpusTags'),
    Buffer.from([vendor.length, 0, 0, 0]),
    vendor,
    Buffer.alloc(4),
  ]);
  return Buffer.concat([
    page(opusHead, 0, 2),
    page(tags, 0, 0),
    page(Buffer.alloc(bytes || Math.min(2_000, 40_000), 7), 312 + seconds * 48_000, 4),
  ]);
}

export class FakeModel implements AssistantModel {
  readonly model = 'claude-haiku-5-5';
  readonly calls: Parameters<AssistantModel['create']>[0][] = [];
  /** Set to make the next calls fail as the provider would. */
  fail: Error | null = null;
  constructor(public text = 'Exide batteries are in the shop.') {}
  create(p: Parameters<AssistantModel['create']>[0]): Promise<ModelReply> {
    this.calls.push(p);
    if (this.fail) return Promise.reject(this.fail);
    const block = { type: 'text' as const, text: this.text };
    return Promise.resolve({
      model: this.model,
      stopReason: 'end_turn',
      blocks: [block],
      content: [block],
      usage: {
        input_tokens: 600,
        output_tokens: 80,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    });
  }
  /** Everything the model was given in one call, as one string. */
  seen(i = this.calls.length - 1): string {
    return JSON.stringify(this.calls[i]?.messages ?? []);
  }
}

const data: AssistantData = {
  searchProducts: () => Promise.resolve([]),
  findWorkshops: () => Promise.resolve([]),
  myOrders: () => Promise.resolve([]),
  myServiceRequests: () => Promise.resolve([]),
  policy: () => Promise.resolve(null),
};

let staff = '';
let msg = 0;
let phoneN = 0;
const versions = new Map<string, number>();
const meter: AiMeter = () => 1_000;

export async function setting(key: Parameters<typeof saveOperationalSetting>[1]['key'], value: unknown) {
  const db = (await testDb()) as unknown as Tx;
  if (staff === '')
    staff = (
      await (
        await testDb()
      )
        .insert(s.users)
        .values({ firebaseUid: `fb-wa-harness-${String(Math.random())}` })
        .returning()
    )[0]!.id;
  const r = await saveOperationalSetting(db, {
    key,
    cityId: null,
    value,
    expectedVersion: versions.get(key) ?? null,
    staffUserId: staff,
  });
  versions.set(key, r.version);
}

export interface Heard {
  /** What the fake engine says it heard, or how it fails. */
  say?: string;
  fail?: SttBilling;
  seconds?: number;
  /** Seconds the engine says it billed; left out = it does not say. */
  billed?: number;
  download?: PhotoDownloadReason | Buffer;
}

export interface SendRecord {
  to: string;
  body: string;
  extra?: unknown;
}

export async function harness(
  opts: { limiter?: RateLimiter; noVoice?: boolean; model?: FakeModel; data?: AssistantData } = {},
) {
  const db = await testDb();
  const t = db as unknown as Tx;
  const { app } = await buildApp({ env: WA_ENV });
  const model = opts.model ?? new FakeModel();
  const runtime = createAssistantRuntime(db, { meter });
  const limiter = opts.limiter ?? new MemoryRateLimiter();
  const sent: SendRecord[] = [];
  const downloads: string[] = [];
  const transcriptions: number[] = [];
  const heard: Heard = { say: 'mujhe exide battery chahiye' };
  const stt: SpeechToText = {
    name: 'sarvam',
    transcribe: ({ seconds }) => {
      transcriptions.push(seconds);
      if (heard.fail) return Promise.reject(new SpeechToTextError('provider_error', 500, heard.fail));
      return Promise.resolve({
        transcript: heard.say ?? '',
        language: 'hi-IN',
        ...(heard.billed === undefined ? {} : { durationSeconds: heard.billed }),
      });
    },
  };
  const download = (id: string) => {
    downloads.push(id);
    if (typeof heard.download === 'string') return Promise.reject(new PhotoDownloadError(heard.download));
    return Promise.resolve(heard.download ?? oggNote(heard.seconds ?? 4));
  };

  const webhook = async (from: string, message: Record<string, unknown>, at = new Date()) => {
    msg += 1;
    const body = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                messages: [
                  {
                    id: `wamid.HARNESS${String(msg)}`,
                    from,
                    timestamp: String(Math.floor(at.getTime() / 1000)),
                    ...message,
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const res = await app.request('/webhooks/whatsapp', {
      method: 'POST',
      body,
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': `sha256=${createHmac('sha256', SECRET).update(body).digest('hex')}`,
      },
    });
    if (res.status !== 200) throw new Error(`webhook ${String(res.status)}`);
  };
  const tick = async (now = new Date()) => {
    await bridgeInboundWhatsApp(t, { cityCode: 'RPR', autoReply: true, now });
    await runWhatsAppAutoReplies({
      db: t,
      model,
      runtime,
      data: opts.data ?? data,
      limiter,
      siteOrigin: 'https://mechdost.com',
      now: () => now,
      ...(opts.noVoice ? {} : { voice: { download, stt } }),
      send: (to, body, extra) => {
        sent.push({ to, body, ...(extra ? { extra } : {}) });
        return Promise.resolve({ providerId: `wamid.HOUT${String(msg)}-${String(sent.length)}` });
      },
    });
  };
  return {
    db,
    t,
    runtime,
    model,
    sent,
    downloads,
    transcriptions,
    heard,
    tick,
    phone: () => {
      phoneN += 1;
      return `9197222${String(30000 + phoneN + Math.floor(Math.random() * 1000) * 10)}`;
    },
    say: async (from: string, text: string) => {
      await webhook(from, { type: 'text', text: { body: text } });
      await tick();
    },
    voice: async (from: string) => {
      await webhook(from, {
        type: 'audio',
        audio: { id: VOICE_MEDIA_ID, mime_type: 'audio/ogg; codecs=opus', voice: true },
      });
      await tick();
    },
    webhook,
  };
}
