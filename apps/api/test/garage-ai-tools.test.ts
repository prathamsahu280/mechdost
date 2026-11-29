/**
 * My Garage AI, second batch, with fake model and speech providers (never a real vendor): switches default OFF, access
 * (sign-in, 403, 404 role-leak, consent), the quote check (codes held to the offered list, masked input, verdict from
 * data), the photo check rules (doubt is "cannot tell", signal stored as an estimate), and the workshop services
 * (message draft guard, upsell notes, voice card: no prices, masked transcript, audio never kept).
 */
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ensureUser, events, getGlobalSetting, grantRole, saveOperationalSetting } from '@mechdost/db/repo';
import { loadGaragePartsSeed, seedGarageParts } from '@mechdost/db/garage-parts-seed';
import * as s from '@mechdost/db/schema';
import type { GarageDto } from '@mechdost/shared/garage';
import type { SettingKey } from '@mechdost/shared/settings';
import { createGarageRecords } from '../src/garage-ai/db-records';
import {
  type EstimateSource,
  type GarageAiTools,
  type RawEstimateDto,
  type RawPhotoDto,
  type RawRewordDto,
  type RawVoiceDto,
} from '../src/garage-ai/provider-tools';
import type { AiResult, GarageAiTier } from '../src/garage-ai/provider';
import { InMemoryGarageRecords } from '../src/garage-ai/records';
import type { SpeechToText } from '../src/garage-ai/stt';
import {
  draftMessage,
  voiceJobCard,
  workshopUpsellCheck,
  type GarageAiToolsDeps,
} from '../src/garage-ai/tools';
import { istMonth, reserveVehicleBudget, usageCostMicroPaise } from '../src/garage-ai/limits';
import { STT_MICRO_PAISE_PER_MINUTE } from '../src/garage-ai/stt';
import { MemoryRateLimiter } from '../src/rate-limit/limiter';
import { ApiError } from '../src/errors';
import { bearer, buildApp, type ErrorJson } from './helpers';

const usage = { inputTokens: 900, outputTokens: 120 };
const ok = <T>(data: T, tier: GarageAiTier = 'fast'): Promise<AiResult<T>> =>
  Promise.resolve({ data, usage, model: `${tier}-test` });

class Fake implements GarageAiTools {
  estimate: RawEstimateDto = { legible: true, lines: [] };
  rewordReply: RawRewordDto = { text: '' };
  photoReply: RawPhotoDto = { photo_clear: true, verdict: 'cannot_tell', observations: [] };
  voiceReply: RawVoiceDto = { lines: [] };
  calls = 0;
  sent: string[] = [];
  lastEstimate: { source: EstimateSource; serviceKeys: readonly string[] } | null = null;
  modelFor(tier: GarageAiTier) {
    return `${tier}-test`;
  }
  readEstimate(input: { source: EstimateSource; serviceKeys: readonly string[] }) {
    this.calls += 1;
    this.lastEstimate = input;
    return ok(this.estimate);
  }
  reword(input: { template: string }) {
    this.calls += 1;
    this.sent.push(input.template);
    return ok(this.rewordReply);
  }
  checkPhoto() {
    this.calls += 1;
    return ok(this.photoReply, 'strong');
  }
  structureVoice(input: { transcript: string }) {
    this.calls += 1;
    this.sent.push(input.transcript);
    return ok(this.voiceReply);
  }
}

class FakeStt implements SpeechToText {
  readonly name = 'sarvam' as const;
  transcript = 'brake pad badalna hai do';
  calls = 0;
  lastSeconds = 0;
  /** What the vendor says it processed (null: the adapter does not report it). */
  vendorSeconds: number | null = null;
  transcribe(input: { seconds: number }) {
    this.calls += 1;
    this.lastSeconds = input.seconds;
    return Promise.resolve({
      transcript: this.transcript,
      language: 'hi-IN',
      durationSeconds: this.vendorSeconds,
    });
  }
}

let ctx: Awaited<ReturnType<typeof buildApp>>;
// Burst limits are per minute: every test starts a new minute so the bursts do not trip each other.
let clock = Date.now();
const limiter = new MemoryRateLimiter(() => clock);
beforeEach(() => {
  clock += 120_000;
});
const fake = new Fake();
const stt = new FakeStt();
let owner: { id: string; headers: Record<string, string> };
let other: { id: string; headers: Record<string, string> };
let vehicleId: string;

async function person(n: string, role?: { role: string; workshopId: string | null }) {
  const identity = {
    firebaseUid: `garage-ai-tools-${n}`,
    phone: `+9198444444${n}`,
    email: `garage-ai-tools-${n}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-garage-ai-tools-0000${n}`, identity);
  const user = await ensureUser(ctx.db, identity);
  if (role) await grantRole(ctx.db, { userId: user.id, ...role, grantedBy: null });
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}

async function setSetting(key: SettingKey, value: number | boolean) {
  const current = await getGlobalSetting(ctx.db, key);
  await saveOperationalSetting(ctx.db, {
    key,
    cityId: null,
    value,
    expectedVersion: current?.version ?? null,
    staffUserId: owner.id,
  });
}

const code = async (res: Response) => ((await res.json()) as ErrorJson).error.code;
const jpeg = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#808080' } })
    .jpeg()
    .toBuffer();

async function upload(
  path: string,
  who: { headers: Record<string, string> },
  fields: Record<string, string>,
) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  form.set('file', new File([new Uint8Array(await jpeg())], 'p.jpg', { type: 'image/jpeg' }));
  const { 'content-type': _ct, ...headers } = who.headers;
  return ctx.app.request(`/v1${path}`, { method: 'POST', headers, body: form });
}
const post = (path: string, who: { headers: Record<string, string> } | null, body: unknown) =>
  ctx.app.request(`/v1${path}`, {
    method: 'POST',
    headers: who?.headers ?? {},
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  ctx = await buildApp({ garageAiTools: fake, speechToText: stt, rateLimiter: limiter });
  // The records adapter reads the real garage of the signed-in owner.
  ctx = await buildApp({
    garageAiTools: fake,
    speechToText: stt,
    rateLimiter: limiter,
    garageRecords: createGarageRecords(ctx.db),
  });
  await seedGarageParts(ctx.db, loadGaragePartsSeed());
  owner = await person('01');
  other = await person('02');
  const created = await ctx.app.request('/v1/me/vehicles', {
    method: 'POST',
    headers: owner.headers,
    body: JSON.stringify({
      type: '2W',
      fuel: 'petrol',
      make: 'Hero',
      model: 'Splendor',
      year: 2023,
      odometerKm: 14_000,
    }),
  });
  vehicleId = ((await created.json()) as { id: string }).id;
  await ctx.app.request('/v1/me/garage/ai-consent', {
    method: 'PUT',
    headers: owner.headers,
    body: JSON.stringify({ granted: true }),
  });
});

describe('switches, sign-in and access', () => {
  it('answers 503 GARAGE_AI_DISABLED when nothing is wired', async () => {
    const bare = await buildApp({});
    const token = bare.verifier.add('token-garage-ai-tools-bare0', { firebaseUid: 'garage-ai-tools-bare' });
    await ensureUser(bare.db, {
      firebaseUid: 'garage-ai-tools-bare',
      phone: '+919844400001',
      email: null,
      emailVerified: false,
    });
    const res = await bare.app.request(`/v1/me/garage/${randomUUID()}/quote-check`, {
      method: 'POST',
      headers: { ...bearer(token), 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'oil change 800', locale: 'en' }),
    });
    expect(res.status).toBe(503);
    expect(await code(res)).toBe('GARAGE_AI_DISABLED');
  });

  it('needs a sign-in on every route; a customer is 403 on the workshop routes', async () => {
    expect(
      (await post(`/me/garage/${vehicleId}/quote-check`, null, { text: 'abc', locale: 'en' })).status,
    ).toBe(401);
    for (const path of ['upsell-check', 'message-draft', 'photo-check', 'voice-card']) {
      const url = `/workshop/requests/SR-RPR-2026-ABCDEF/${path}`;
      expect((await post(url, null, {})).status).toBe(401);
      expect((await post(url, owner, {})).status).toBe(403);
    }
  });

  it('every tool is OFF until the admin switches it on, and the model is never called while off', async () => {
    const before = fake.calls;
    const res = await post(`/me/garage/${vehicleId}/quote-check`, owner, {
      text: 'oil change 800',
      locale: 'en',
    });
    expect(res.status).toBe(503);
    expect(await code(res)).toBe('GARAGE_AI_FEATURE_OFF');
    const photo = await upload(`/me/garage/${vehicleId}/photo-check`, owner, { family: 'tyre' });
    expect(photo.status).toBe(503);
    expect(fake.calls).toBe(before);
  });
});

describe('quote check', () => {
  beforeAll(async () => {
    await setSetting('garage_ai.quote_check_enabled', true);
  });

  it('is 404 for another person, 403 without the AI consent, and 422 without text', async () => {
    const before = fake.calls;
    expect(
      (await post(`/me/garage/${vehicleId}/quote-check`, other, { text: 'oil 800', locale: 'en' })).status,
    ).toBe(404);
    expect((await post(`/me/garage/${vehicleId}/quote-check`, owner, { locale: 'en' })).status).toBe(422);
    await ctx.app.request('/v1/me/garage/ai-consent', {
      method: 'PUT',
      headers: owner.headers,
      body: JSON.stringify({ granted: false }),
    });
    const res = await post(`/me/garage/${vehicleId}/quote-check`, owner, { text: 'oil 800', locale: 'en' });
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('GARAGE_AI_CONSENT_REQUIRED');
    expect(fake.calls).toBe(before);
    await ctx.app.request('/v1/me/garage/ai-consent', {
      method: 'PUT',
      headers: owner.headers,
      body: JSON.stringify({ granted: true }),
    });
  });

  it('masks numbers before the model, holds codes to the offered list, and never invents a price range', async () => {
    fake.estimate = {
      legible: true,
      lines: [
        {
          description: 'Engine oil change',
          qty: 1,
          unit_price_rupees: 800,
          line_total_rupees: null,
          service_key: 'oil-change', // not offered (no local data): must become null
          part_code: 'engine_oil',
        },
      ],
    };
    const res = await post(`/me/garage/${vehicleId}/quote-check`, owner, {
      text: 'Call 9876543210. Engine oil change 800',
      locale: 'en',
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const body = (await res.json()) as {
      aiGenerated: boolean;
      status: string;
      lines: {
        verdict: string;
        typical: unknown;
        serviceKey: string | null;
        unitPaise: number;
        upsell: unknown[];
      }[];
    };
    expect(body.aiGenerated).toBe(true);
    expect(body.lines[0]).toMatchObject({
      verdict: 'not_enough_data',
      typical: null,
      serviceKey: null,
      unitPaise: 80_000,
    });
    expect(fake.lastEstimate?.source).toMatchObject({ kind: 'text' });
    expect(JSON.stringify(fake.lastEstimate?.source)).not.toContain('9876543210');
    expect(body.lines[0]?.upsell).toEqual([]); // the upsell guard is a separate switch, still off
  });

  it('answers no_lines when the model finds none, and logs an event without any text', async () => {
    fake.estimate = { legible: false, lines: [] };
    const res = await post(`/me/garage/${vehicleId}/quote-check`, owner, { text: 'blurry', locale: 'en' });
    expect(((await res.json()) as { status: string }).status).toBe('no_lines');
    const rows = await ctx.db.select().from(events);
    const mine = rows.filter((e) => e.event === 'garage_ai_quote_checked');
    expect(mine.length).toBeGreaterThan(0);
    expect(JSON.stringify(mine)).not.toContain('blurry');
  });
});

describe('photo part check', () => {
  beforeAll(async () => {
    await setSetting('garage_ai.photo_check_enabled', true);
  });
  const run = async (reply: RawPhotoDto) => {
    fake.photoReply = reply;
    const res = await upload(`/me/garage/${vehicleId}/photo-check`, owner, { family: 'tyre' });
    expect(res.status).toBe(200);
    return (await res.json()) as {
      verdict: string;
      observations: string[];
      estimated: boolean;
      signalId: string | null;
    };
  };

  it('"looks fine" needs a clear photo and no sign of wear; doubt is always "cannot tell"', async () => {
    expect((await run({ photo_clear: true, verdict: 'looks_fine', observations: [] })).verdict).toBe(
      'looks_fine',
    );
    expect((await run({ photo_clear: false, verdict: 'looks_fine', observations: [] })).verdict).toBe(
      'cannot_tell',
    );
    expect(
      (await run({ photo_clear: true, verdict: 'looks_fine', observations: ['tread_looks_low'] })).verdict,
    ).toBe('cannot_tell');
    expect((await run({ photo_clear: true, verdict: 'looks_worn', observations: [] })).verdict).toBe(
      'cannot_tell',
    );
    const worn = await run({ photo_clear: true, verdict: 'looks_worn', observations: ['tread_looks_low'] });
    expect(worn).toMatchObject({ verdict: 'looks_worn', estimated: true });
  });

  it('stores an append-only estimated signal that never touches the part checks', async () => {
    const signals = await ctx.db.select().from(s.vehiclePhotoSignals);
    expect(signals.length).toBeGreaterThanOrEqual(5);
    expect(signals.every((r) => r.source === 'owner' && r.vehicleId === vehicleId)).toBe(true);
    expect(await ctx.db.select().from(s.vehiclePartChecks)).toHaveLength(0);
    await expect(ctx.db.update(s.vehiclePhotoSignals).set({ verdict: 'looks_fine' })).rejects.toThrow();
  });

  it('is 404 for another person and 422 for an unknown part family', async () => {
    expect((await upload(`/me/garage/${vehicleId}/photo-check`, other, { family: 'tyre' })).status).toBe(404);
    expect((await upload(`/me/garage/${vehicleId}/photo-check`, owner, { family: 'engine' })).status).toBe(
      422,
    );
  });
});

// ── Workshop services, called directly with a job stub (the HTTP path needs a full service request) ──────────────

const request = (over: Partial<Parameters<typeof draftMessage>[1]['request']> = {}) => ({
  requestId: randomUUID(),
  ownerId: randomUUID(),
  workshopId: randomUUID(),
  vehicleId: 'veh-ws-1',
  status: 'in_progress',
  vehicleText: 'Hero Splendor',
  customerFirstName: 'Asha',
  workshopName: 'Raipur Motors',
  estimateLines: [{ description: 'Engine oil change', qty: 1 }],
  ...over,
});

function wsDeps(
  records: InMemoryGarageRecords,
  tools: Fake,
  sttOverride: SpeechToText | null = stt,
): GarageAiToolsDeps {
  return {
    db: ctx.db,
    rateLimiter: new MemoryRateLimiter(),
    tools,
    records,
    stt: sttOverride,
    defaultCityCode: 'RPR',
  };
}

const garageFor = (parts: Partial<GarageDto['parts'][number]>[]): GarageDto =>
  ({
    vehicle: { id: 'veh-ws-1', odometerKm: 24_900 },
    parts: parts.map((p) => ({
      nameKey: 'k',
      safetyCritical: false,
      status: 'not_checked',
      lifeLeftPct: null,
      replaceBy: { km: null, date: null },
      lastCheckedAt: null,
      checkId: null,
      ...p,
    })),
    history: [],
    papers: [],
    reminders: [],
  }) as unknown as GarageDto;

describe('message draft', () => {
  it('says nothing is due and makes no model call when no work is due', async () => {
    const tools = new Fake();
    const records = new InMemoryGarageRecords();
    records.addVehicle('o', {
      id: 'veh-ws-1',
      type: '2W',
      fuel: 'petrol',
      make: 'Hero',
      model: 'S',
      year: 2020,
    });
    records.setSnapshot(
      'veh-ws-1',
      garageFor([{ code: 'engine_oil', nameEn: 'Engine oil', nameHi: 'इंजन ऑयल' }]),
    );
    const out = await draftMessage(wsDeps(records, tools), {
      userId: randomUUID(),
      request: request({ ownerId: 'o' }),
      channel: 'whatsapp',
      language: 'en',
    });
    expect(out).toMatchObject({ status: 'nothing_due', text: '', reworded: false });
    expect(tools.calls).toBe(0);
  });

  it('fills names and work by code; the model sees only the template with placeholders', async () => {
    const tools = new Fake();
    tools.rewordReply = {
      text: 'Hi {{name}}! {{workshop}} here: your {{vehicle}} is due for {{work}}. Shall we book a time?',
    };
    const records = new InMemoryGarageRecords();
    records.addVehicle('o', {
      id: 'veh-ws-1',
      type: '2W',
      fuel: 'petrol',
      make: 'Hero',
      model: 'S',
      year: 2020,
    });
    records.setSnapshot(
      'veh-ws-1',
      garageFor([{ code: 'engine_oil', nameEn: 'Engine oil', nameHi: 'इंजन ऑयल', status: 'due' }]),
    );
    const out = await draftMessage(wsDeps(records, tools), {
      userId: randomUUID(),
      request: request({ ownerId: 'o' }),
      channel: 'sms',
      language: 'en',
    });
    expect(out.status).toBe('drafted');
    expect(out.reworded).toBe(true);
    expect(out.text).toBe(
      'Hi Asha! Raipur Motors here: your Hero Splendor is due for Engine oil. Shall we book a time?',
    );
    expect(tools.sent[0]).toContain('{{name}}');
    expect(tools.sent[0]).not.toContain('Asha');
    expect(out.dueParts).toEqual(['engine_oil']);
  });

  it('falls back to the plain template when the reword adds a number, a link or drops a placeholder', async () => {
    const tools = new Fake();
    tools.rewordReply = { text: 'Hi {{name}}, pay 500 rupees now at https://x.example {{work}}' };
    const records = new InMemoryGarageRecords();
    records.addVehicle('o', {
      id: 'veh-ws-1',
      type: '2W',
      fuel: 'petrol',
      make: 'Hero',
      model: 'S',
      year: 2020,
    });
    records.setSnapshot(
      'veh-ws-1',
      garageFor([{ code: 'chain', nameEn: 'Chain', nameHi: 'चेन', status: 'due' }]),
    );
    const out = await draftMessage(wsDeps(records, tools), {
      userId: randomUUID(),
      request: request({ ownerId: 'o' }),
      channel: 'whatsapp',
      language: 'hinglish',
    });
    expect(out.reworded).toBe(false);
    expect(out.text).toContain('Asha');
    expect(out.text).not.toMatch(/https?:|500/);
  });
});

describe('upsell guard (workshop)', () => {
  it('cites the record for a part the owner had checked as good, and says no_vehicle without one', async () => {
    const tools = new Fake();
    tools.estimate = {
      legible: true,
      lines: [
        {
          description: 'Air filter replace',
          qty: 1,
          unit_price_rupees: 300,
          line_total_rupees: null,
          service_key: null,
          part_code: 'air_filter',
        },
      ],
    };
    const records = new InMemoryGarageRecords();
    records.addVehicle('o', {
      id: 'veh-ws-1',
      type: '2W',
      fuel: 'petrol',
      make: 'Hero',
      model: 'S',
      year: 2020,
    });
    const checked = new Date(Date.now() - 20 * 86_400_000).toISOString();
    records.setSnapshot(
      'veh-ws-1',
      garageFor([
        {
          code: 'air_filter',
          nameEn: 'Air filter',
          nameHi: 'एयर फ़िल्टर',
          status: 'good',
          lifeLeftPct: 85,
          lastCheckedAt: checked,
          checkId: 'chk-9',
        },
      ]),
    );
    const out = await workshopUpsellCheck(wsDeps(records, tools), {
      userId: randomUUID(),
      request: request({ ownerId: 'o' }),
    });
    expect(out.status).toBe('ok');
    expect(out.lines[0]?.upsell[0]).toMatchObject({
      reason: 'checked_good',
      recordId: 'chk-9',
      partCode: 'air_filter',
    });
    // The estimate lines go to the model as words only: no prices.
    expect(JSON.stringify(tools.lastEstimate?.source)).not.toContain('300');

    const none = await workshopUpsellCheck(wsDeps(records, tools), {
      userId: randomUUID(),
      request: request({ ownerId: 'o', vehicleId: null }),
    });
    expect(none.status).toBe('no_vehicle');
  });
});

// Minimal MediaRecorder-style WebM of a chosen length (EBML header, unknown-size Segment, one Cluster).
const ebmlSize = (n: number) => (n < 0x7f ? [0x80 | n] : [0x40 | (n >> 8), n & 0xff]);
const el = (id: number[], payload: number[]) => [...id, ...ebmlSize(payload.length), ...payload];
const unknownSize = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
function webmOf(seconds: number, padBytes = 0): Buffer {
  const header = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x86], [0x01]));
  const info = el([0x15, 0x49, 0xa9, 0x66], [...el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40])]);
  const tracks = el([0x16, 0x54, 0xae, 0x6b], el([0xae], el([0xd7], [0x01])));
  const block = (ms: number) => el([0xa3], [0x81, (ms >> 8) & 0xff, ms & 0xff, 0x80, 1, 2, 3]);
  const tc = seconds * 1000;
  const cluster = [
    0x1f,
    0x43,
    0xb6,
    0x75,
    ...unknownSize,
    ...el([0xe7], [(tc >>> 24) & 255, (tc >>> 16) & 255, (tc >>> 8) & 255, tc & 255]),
    ...block(0),
    ...(padBytes > 0 ? el([0xec], new Array<number>(Math.min(padBytes, 120)).fill(0)) : []),
  ];
  const body = Buffer.from([
    ...header,
    0x18,
    0x53,
    0x80,
    0x67,
    ...unknownSize,
    ...info,
    ...tracks,
    ...cluster,
  ]);
  return padBytes > 120 ? Buffer.concat([body, Buffer.alloc(padBytes - 120)]) : body;
}

describe('voice job card', () => {
  const voiceReq = request();
  const records = new InMemoryGarageRecords();
  const call = (
    tools: Fake,
    over: { audio?: Buffer; declaredSeconds?: number; deps?: GarageAiToolsDeps } = {},
  ) =>
    voiceJobCard(over.deps ?? wsDeps(records, tools), {
      userId: randomUUID(),
      request: voiceReq,
      audio: over.audio ?? webmOf(8),
      ...(over.declaredSeconds === undefined ? {} : { declaredSeconds: over.declaredSeconds }),
    });

  it('turns speech into lines: unknown part codes become null, quantities are clamped, no price field exists', async () => {
    const tools = new Fake();
    tools.voiceReply = {
      lines: [
        { part_code: 'brake_pads', action: 'replace', qty: 2, text: 'brake pad' },
        { part_code: 'not_a_real_code', action: 'inspect', qty: 500, text: 'something odd' },
      ],
    };
    stt.transcript = 'brake pad badalna hai do, call 9876543210';
    const out = await call(tools);
    expect(out.status).toBe('ok');
    expect(out.lines).toEqual([
      { partCode: 'brake_pads', action: 'replace', qty: 2, text: 'brake pad' },
      { partCode: null, action: 'inspect', qty: 99, text: 'something odd' },
    ]);
    expect(out.transcript).not.toContain('9876543210'); // masked before it is shown or sent on
    expect(tools.sent[0]).not.toContain('9876543210');
    expect(JSON.stringify(out)).not.toMatch(/paise|price|rupee/i);
    const rows = (await ctx.db.select().from(events)).filter((e) => e.event === 'garage_ai_voice_card');
    expect(JSON.stringify(rows)).not.toContain('brake pad');
  });

  it('says nothing_heard for an empty transcript and does not call the model', async () => {
    const tools = new Fake();
    stt.transcript = '  ';
    const out = await call(tools);
    expect(out).toMatchObject({ status: 'nothing_heard', lines: [] });
    expect(tools.calls).toBe(0);
  });

  it('measures the length from the audio: a lying "seconds" cannot lower what is metered or sent', async () => {
    const tools = new Fake();
    stt.transcript = 'oil change';
    const limiter = new MemoryRateLimiter();
    const deps = { ...wsDeps(records, tools), rateLimiter: limiter };
    const before = stt.lastSeconds;
    await call(tools, { audio: webmOf(20), declaredSeconds: 1, deps });
    expect(stt.lastSeconds).toBe(20); // measured 20 s beats the claimed 1 s
    expect(stt.lastSeconds).not.toBe(before);
    // and a claim above the measured length raises it (never lower)
    await call(tools, { audio: webmOf(5), declaredSeconds: 12, deps });
    expect(stt.lastSeconds).toBe(12);
  });

  it('refuses audio longer than 30 seconds, padded audio, a type it cannot read and junk, before the vendor is called', async () => {
    const tools = new Fake();
    const before = stt.calls;
    await expect(call(tools, { audio: webmOf(40) })).rejects.toMatchObject({
      status: 422,
      code: 'VOICE_TOO_LONG',
    });
    // 3 seconds that weigh 300 KB: more bytes per second than any voice codec writes
    await expect(call(tools, { audio: webmOf(3, 300_000) })).rejects.toMatchObject({
      status: 422,
      code: 'VOICE_UNREADABLE',
    });
    await expect(call(tools, { audio: Buffer.from('not audio at all, just text') })).rejects.toMatchObject({
      status: 422,
      code: 'UPLOAD_TYPE',
    });
    await expect(call(tools, { audio: webmOf(8).subarray(0, 40) })).rejects.toMatchObject({ status: 422 });
    expect(stt.calls).toBe(before);
  });

  it('reconciles with the vendor-reported duration: only what was really processed stays charged', async () => {
    const tools = new Fake();
    tools.voiceReply = { lines: [{ part_code: null, action: 'inspect', qty: 1, text: 'check chain' }] };
    stt.transcript = 'chain check karo';
    stt.vendorSeconds = 2;
    const limiter = new MemoryRateLimiter();
    const workshopId = randomUUID();
    const deps = { ...wsDeps(records, tools), rateLimiter: limiter };
    const req = request({ workshopId });
    await voiceJobCard(deps, { userId: randomUUID(), request: req, audio: webmOf(20), declaredSeconds: 20 });
    stt.vendorSeconds = null;
    const rule = { name: 'garage_ai_workshop_month', limit: 15_000 * 1_000_000, windowSeconds: 35 * 86_400 };
    const probe = await limiter.hit(rule, `${workshopId}:${istMonth(new Date())}`, 1);
    const used = rule.limit - probe.remaining - 1;
    const expected =
      Math.ceil((2 / 60) * STT_MICRO_PAISE_PER_MINUTE.sarvam) + usageCostMicroPaise('fast', usage);
    expect(used).toBe(expected);
  });

  it('is 503 without a speech vendor, and refused once the workshop month budget is used', async () => {
    const tools = new Fake();
    await expect(call(tools, { deps: wsDeps(records, tools, null) })).rejects.toMatchObject({
      status: 503,
      code: 'GARAGE_AI_DISABLED',
    });
    await setSetting('garage_ai.workshop_month_cap_paise', 0);
    const err = await call(tools).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('GARAGE_AI_BUDGET_REACHED');
    await setSetting('garage_ai.workshop_month_cap_paise', 15_000);
  });
});

describe('quote check PDFs and budget reconciliation', () => {
  const pdf = (pages: number) =>
    Buffer.from(
      `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count ${String(pages)} >> endobj\n` +
        Array.from(
          { length: pages },
          (_, i) => `${String(i + 3)} 0 obj << /Type /Page /Parent 2 0 R >> endobj\n`,
        ).join('') +
        '%%EOF',
    );
  const sendPdf = async (bytes: Buffer) => {
    const form = new FormData();
    form.set('file', new File([new Uint8Array(bytes)], 'quote.pdf', { type: 'application/pdf' }));
    const { 'content-type': _ct, ...headers } = owner.headers;
    return ctx.app.request(`/v1/me/garage/${vehicleId}/quote-check`, { method: 'POST', headers, body: form });
  };

  it('refuses a 10-page PDF (and one with no countable pages) before the model, with a clear code', async () => {
    const before = fake.calls;
    const long = await sendPdf(pdf(10));
    expect(long.status).toBe(422);
    expect(await code(long)).toBe('PDF_TOO_LONG');
    const opaque = await sendPdf(
      Buffer.from('%PDF-1.5\n1 0 obj << /Filter /FlateDecode >> stream xx endstream endobj'),
    );
    expect(opaque.status).toBe(422);
    expect(await code(opaque)).toBe('PDF_UNREADABLE');
    expect(fake.calls).toBe(before);
  });

  it('reads a 2-page PDF, telling the model the counted pages', async () => {
    fake.estimate = { legible: true, lines: [] };
    const res = await sendPdf(pdf(2));
    expect(res.status).toBe(200);
    expect(fake.lastEstimate?.source).toMatchObject({ kind: 'pdf', pages: 2 });
  });

  it('settles a reservation with the actual usage: the unused part is credited back, an overrun charged', async () => {
    const limiter = new MemoryRateLimiter();
    const deps = { db: ctx.db, rateLimiter: limiter };
    const id = randomUUID();
    const rule = { name: 'garage_ai_vehicle_month', limit: 1_000 * 1_000_000, windowSeconds: 35 * 86_400 };
    const key = `${id}:${istMonth(new Date())}`;
    let probes = 0;
    const used = async () => {
      probes += 1;
      return rule.limit - (await limiter.hit(rule, key, 1)).remaining - probes;
    };
    const first = await reserveVehicleBudget(deps, id, 800_000);
    await first.settle(300_000);
    expect(await used()).toBe(300_000);
    const second = await reserveVehicleBudget(deps, id, 100_000);
    await second.settle(250_000);
    expect(await used()).toBe(550_000);
  });
});
