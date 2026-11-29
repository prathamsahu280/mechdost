/**
 * My Garage AI over HTTP with a fake model (never the real API): the guards (switches, caps, fail-closed limits,
 * role-leak 404), masking in code, citation filtering, the refusal path, the paper retry rule and the events.
 */
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ensureUser, events, getGlobalSetting, saveOperationalSetting } from '@mechdost/db/repo';
import fixtureEn from '@mechdost/shared/i18n/en.json';
import fixtureHi from '@mechdost/shared/i18n/hi.json';
import {
  GarageAiProviderError,
  type AiResult,
  type GarageAiProvider,
  type GarageAiTier,
  type RawAnswerDto,
  type RawPaperReadDto,
  type RawSummaryDto,
} from '../src/garage-ai/provider';
import { InMemoryGarageRecords, type GarageRecord } from '../src/garage-ai/records';
import { MemoryRateLimiter, RateLimitUnavailable, type RateLimiter } from '../src/rate-limit/limiter';
import { eq } from '@mechdost/db/testing';
import { bearer, buildApp, type ErrorJson } from './helpers';

const usage = { inputTokens: 1000, outputTokens: 100 };
const paper = (over: Partial<RawPaperReadDto> = {}): RawPaperReadDto => ({
  kind: 'insurance',
  legible: true,
  contains_aadhaar: false,
  valid_from: '2025-12-04',
  valid_until: '2026-12-03',
  issuer: 'Acme General Insurance',
  number: 'POL-1234-5678-9012-4821',
  registration: 'CG04AB1234',
  policy_type: 'package',
  fuel: 'petrol',
  confidence: { kind: 0.99, valid_from: 0.95, valid_until: 0.97, issuer: 0.9, number: 0.9 },
  ...over,
});

class FakeAi implements GarageAiProvider {
  paperReplies: (RawPaperReadDto | Error)[] = [paper()];
  summaryReply: RawSummaryDto | Error = { sentences: [] };
  answerReply: RawAnswerDto | Error = {
    answerable: false,
    refusal: 'none',
    answer: '',
    citations: [],
  };
  readonly paperTiers: GarageAiTier[] = [];
  readonly prompts: string[] = [];
  summaryCalls = 0;
  answerCalls = 0;

  modelFor(tier: GarageAiTier) {
    return tier === 'strong' ? 'strong-test' : 'fast-test';
  }
  private out<T>(data: T | Error, tier: GarageAiTier): Promise<AiResult<T>> {
    if (data instanceof Error) return Promise.reject(data);
    return Promise.resolve({ data, usage, model: this.modelFor(tier) });
  }
  readPaper(input: { image: Buffer; tier: GarageAiTier }) {
    this.paperTiers.push(input.tier);
    const reply = this.paperReplies[Math.min(this.paperTiers.length - 1, this.paperReplies.length - 1)];
    return this.out(reply!, input.tier);
  }
  summarise(input: { records: { text: string }[] }) {
    this.summaryCalls += 1;
    this.prompts.push(input.records.map((r) => r.text).join('\n'));
    return this.out(this.summaryReply, 'fast');
  }
  answer(input: { records: { text: string }[]; question: string }) {
    this.answerCalls += 1;
    this.prompts.push(input.records.map((r) => r.text).join('\n'), input.question);
    return this.out(this.answerReply, 'fast');
  }
}

const rec = (id: string, text: string, kind: GarageRecord['kind'] = 'service', date = '2026-05-01') => ({
  id,
  kind,
  date,
  text,
});

async function setup(opts: { limiter?: RateLimiter } = {}) {
  const ai = new FakeAi();
  const records = new InMemoryGarageRecords();
  const ctx = await buildApp({
    garageAi: ai,
    garageRecords: records,
    ...(opts.limiter ? { rateLimiter: opts.limiter } : {}),
  });
  const person = async (n: string) => {
    const identity = {
      firebaseUid: `garage-ai-${n}`,
      phone: `+9198555${n.padStart(5, '0')}`,
      email: null,
      emailVerified: false,
    };
    const token = ctx.verifier.add(`token-garage-ai-${n}-000000`, identity);
    const user = await ensureUser(ctx.db, identity);
    return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
  };
  const owner = await person(`${Math.floor(Math.random() * 90000) + 10000}`);
  const vehicleId = randomUUID();
  const rOil = randomUUID();
  const rIns = randomUUID();
  records.addVehicle(
    owner.id,
    { id: vehicleId, type: 'bike', fuel: 'petrol', make: 'Honda', model: 'Activa', year: 2021 },
    [
      rec(rOil, 'Oil change at 24,100 km', 'service', '2026-05-01'),
      rec(rIns, 'Insurance valid until 2026-12-03, policy POL-1234-5678-9012-4821', 'paper', '2025-12-04'),
    ],
  );
  const url = (path: string) => `/v1/me/garage/${vehicleId}${path}`;
  const post = (path: string, who: { headers: Record<string, string> }, body: unknown, vid = vehicleId) =>
    ctx.app.request(`/v1/me/garage/${vid}${path}`, {
      method: 'POST',
      headers: who.headers,
      body: JSON.stringify(body),
    });
  return { ...ctx, ai, records, owner, vehicleId, rOil, rIns, url, post, person };
}

const code = async (res: Response) => ((await res.json()) as ErrorJson).error.code;
const ask = (question = 'When did I last change the oil?', locale: 'en' | 'hi' = 'en') => ({
  question,
  locale,
});

async function setSetting(
  db: Parameters<typeof saveOperationalSetting>[0],
  key: Parameters<typeof saveOperationalSetting>[1]['key'],
  value: number | boolean,
) {
  const admin = await ensureUser(db, {
    firebaseUid: 'garage-ai-admin',
    phone: '+919800000888',
    email: null,
    emailVerified: false,
  });
  const current = await getGlobalSetting(db, key);
  await saveOperationalSetting(db, {
    key,
    cityId: null,
    value,
    expectedVersion: current?.version ?? null,
    staffUserId: admin.id,
  });
}

async function png(): Promise<Buffer> {
  return sharp({ create: { width: 64, height: 48, channels: 3, background: '#ffffff' } })
    .jpeg()
    .toBuffer();
}
async function paperUpload(
  s: Awaited<ReturnType<typeof setup>>,
  who = s.owner,
  vehicleId = s.vehicleId,
  bytes?: Buffer,
) {
  const form = new FormData();
  form.set('file', new File([new Uint8Array(bytes ?? (await png()))], 'p.jpg', { type: 'image/jpeg' }));
  const { 'content-type': _ct, ...headers } = who.headers;
  return s.app.request(`/v1/me/garage/${vehicleId}/papers/read`, { method: 'POST', headers, body: form });
}

describe('My Garage AI: switch and access', () => {
  it('answers 503 GARAGE_AI_DISABLED when no model is wired (flag off or no key)', async () => {
    const ctx = await buildApp({});
    const token = ctx.verifier.add('token-garage-ai-off-0000000', { firebaseUid: 'garage-ai-off' });
    await ensureUser(ctx.db, {
      firebaseUid: 'garage-ai-off',
      phone: '+919855500001',
      email: null,
      emailVerified: false,
    });
    const res = await ctx.app.request(`/v1/me/garage/${randomUUID()}/ask`, {
      method: 'POST',
      headers: { ...bearer(token), 'content-type': 'application/json' },
      body: JSON.stringify(ask()),
    });
    expect(res.status).toBe(503);
    expect(await code(res)).toBe('GARAGE_AI_DISABLED');
  });

  it('needs a sign-in', async () => {
    const s = await setup();
    const res = await s.app.request(s.url('/ask'), { method: 'POST', body: JSON.stringify(ask()) });
    expect(res.status).toBe(401);
  });

  it("role-leak: another person's vehicle is 404 on all three routes and the model is never called", async () => {
    const s = await setup();
    const other = await s.person(`${Math.floor(Math.random() * 90000) + 10000}`);
    expect((await s.post('/ask', other, ask())).status).toBe(404);
    const sum = await s.app.request(s.url('/summary?locale=en'), { headers: other.headers });
    expect(sum.status).toBe(404);
    expect((await paperUpload(s, other)).status).toBe(404);
    expect((await s.post('/ask', s.owner, ask(), randomUUID())).status).toBe(404);
    expect(s.ai.answerCalls + s.ai.summaryCalls + s.ai.paperTiers.length).toBe(0);
  });

  it('is 403 without the AI consent (when the consent exists) and calls nothing', async () => {
    const s = await setup();
    s.records.setConsent(s.owner.id, false);
    const res = await s.post('/ask', s.owner, ask());
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('GARAGE_AI_CONSENT_REQUIRED');
    expect(s.ai.answerCalls).toBe(0);
  });

  it('respects the admin switch per feature', async () => {
    const s = await setup();
    await setSetting(s.db, 'garage_ai.ask_enabled', false);
    try {
      const res = await s.post('/ask', s.owner, ask());
      expect(res.status).toBe(503);
      expect(await code(res)).toBe('GARAGE_AI_FEATURE_OFF');
      expect(s.ai.answerCalls).toBe(0);
    } finally {
      await setSetting(s.db, 'garage_ai.ask_enabled', true);
    }
  });
});

describe('My Garage AI: grounded answers (feature 3)', () => {
  it('answers with citations that are real record ids and masks numbers it was given', async () => {
    const s = await setup();
    s.ai.answerReply = {
      answerable: true,
      refusal: 'none',
      answer: 'Your last oil change was on 2026-05-01 at 24,100 km (policy POL-1234-5678-9012-4821).',
      citations: [{ record_id: 'R1', quote: 'Oil change at 24,100 km' }],
    };
    const res = await s.post('/ask', s.owner, ask());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body = (await res.json()) as {
      status: string;
      answer: string;
      citedRecordIds: string[];
      aiGenerated: boolean;
    };
    expect(body.status).toBe('answered');
    expect(body.aiGenerated).toBe(true);
    expect(body.citedRecordIds).toEqual([s.rOil]);
    // The full number never leaves: not to the model, not back to the user.
    expect(body.answer).not.toContain('POL-1234-5678-9012-4821');
    expect(body.answer).toContain('••••4821');
    expect(s.ai.prompts.join('\n')).not.toContain('POL-1234-5678-9012-4821');
    expect(s.ai.prompts.join('\n')).toContain('••••4821');
  });

  it('replaces an answer with no valid citation by the fixed "not in your records" text (en and hi)', async () => {
    const s = await setup();
    s.ai.answerReply = {
      answerable: true,
      refusal: 'none',
      answer: 'It was Tuesday.',
      citations: [{ record_id: 'R77', quote: 'Tuesday' }],
    };
    const en = (await (await s.post('/ask', s.owner, ask())).json()) as {
      status: string;
      answer: string;
      citedRecordIds: string[];
    };
    expect(en).toMatchObject({
      status: 'not_in_records',
      answer: fixtureEn.garageAi.notFound,
      citedRecordIds: [],
    });
    s.ai.answerReply = {
      answerable: false,
      refusal: 'none',
      answer: 'Maybe 2020',
      citations: [{ record_id: 'R1', quote: 'Oil change' }],
    };
    const hi = (await (await s.post('/ask', s.owner, ask('कब?', 'hi'))).json()) as { answer: string };
    expect(hi.answer).toBe(fixtureHi.garageAi.notFound);
  });

  it('refuses a diagnosis question and suggests an inspection', async () => {
    const s = await setup();
    s.ai.answerReply = {
      answerable: false,
      refusal: 'diagnosis',
      answer: 'It is the bearings',
      citations: [{ record_id: 'R1', quote: 'Oil change' }],
    };
    const body = (await (await s.post('/ask', s.owner, ask('Is the noise serious?'))).json()) as {
      status: string;
      answer: string;
      suggestInspection: boolean;
    };
    expect(body).toMatchObject({
      status: 'refused_diagnosis',
      suggestInspection: true,
      answer: fixtureEn.garageAi.refusedDiagnosis,
    });
    expect(body.answer).not.toContain('bearings');
  });

  it('does not call the model when the vehicle has no records', async () => {
    const s = await setup();
    const empty = randomUUID();
    s.records.addVehicle(s.owner.id, {
      id: empty,
      type: 'car',
      fuel: null,
      make: null,
      model: null,
      year: null,
    });
    const res = await s.post('/ask', s.owner, ask(), empty);
    expect(((await res.json()) as { status: string }).status).toBe('not_in_records');
    expect(s.ai.answerCalls).toBe(0);
  });

  it('validates the body strictly (300 characters, known locale, no extra fields)', async () => {
    const s = await setup();
    for (const bad of [
      {},
      { question: 'x'.repeat(301), locale: 'en' },
      { question: 'ok question', locale: 'fr' },
      { question: 'ok question', locale: 'en', vehicleId: randomUUID() },
      { question: ' ', locale: 'en' },
    ]) {
      // A fresh person each time: the per-minute burst limit counts invalid requests too.
      const who = await s.person(String(Math.floor(Math.random() * 90000) + 10000));
      expect((await s.post('/ask', who, bad)).status).toBe(400);
    }
    expect(s.ai.answerCalls).toBe(0);
  });

  it('maps a provider failure to 502 GARAGE_AI_UNAVAILABLE', async () => {
    const s = await setup();
    s.ai.answerReply = new GarageAiProviderError('provider_error', 500);
    const res = await s.post('/ask', s.owner, ask());
    expect(res.status).toBe(502);
    expect(await code(res)).toBe('GARAGE_AI_UNAVAILABLE');
  });

  it('stops at the per-person daily limit (admin setting) before calling the model', async () => {
    const s = await setup({ limiter: new MemoryRateLimiter(() => 5_000_000) });
    await setSetting(s.db, 'garage_ai.asks_per_user_day', 1);
    try {
      s.ai.answerReply = {
        answerable: true,
        refusal: 'none',
        answer: 'Oil changed.',
        citations: [{ record_id: 'R1', quote: 'Oil change' }],
      };
      expect((await s.post('/ask', s.owner, ask())).status).toBe(200);
      const over = await s.post('/ask', s.owner, ask());
      expect(over.status).toBe(429);
      expect(await code(over)).toBe('GARAGE_AI_DAILY_LIMIT');
      expect(s.ai.answerCalls).toBe(1);
    } finally {
      await setSetting(s.db, 'garage_ai.asks_per_user_day', 20);
    }
  });

  it('stops at the site-wide daily cap', async () => {
    const s = await setup();
    await setSetting(s.db, 'garage_ai.daily_site_calls', 0);
    try {
      const res = await s.post('/ask', s.owner, ask());
      expect(res.status).toBe(429);
      expect(await code(res)).toBe('GARAGE_AI_DAILY_LIMIT');
      expect(s.ai.answerCalls).toBe(0);
    } finally {
      await setSetting(s.db, 'garage_ai.daily_site_calls', 1000);
    }
  });

  it('stops at the vehicle monthly cost cap', async () => {
    const s = await setup();
    await setSetting(s.db, 'garage_ai.vehicle_month_cap_paise', 1);
    try {
      const res = await s.post('/ask', s.owner, ask());
      expect(res.status).toBe(429);
      expect(await code(res)).toBe('GARAGE_AI_BUDGET_REACHED');
      expect(s.ai.answerCalls).toBe(0);
    } finally {
      await setSetting(s.db, 'garage_ai.vehicle_month_cap_paise', 1000);
    }
  });

  it('fails closed when the counter store cannot answer', async () => {
    const broken: RateLimiter = {
      hit: (rule) =>
        rule.failClosed ? Promise.reject(new RateLimitUnavailable()) : new MemoryRateLimiter().hit(rule, 'k'),
      reset: () => Promise.resolve(),
    };
    const s = await setup({ limiter: broken });
    const res = await s.post('/ask', s.owner, ask());
    expect(res.status).toBe(503);
    expect(await code(res)).toBe('GARAGE_AI_UNAVAILABLE');
    expect(s.ai.answerCalls).toBe(0);
  });

  it('rate limits asks per person per minute', async () => {
    const s = await setup();
    s.ai.answerReply = {
      answerable: true,
      refusal: 'none',
      answer: 'Oil changed.',
      citations: [{ record_id: 'R1', quote: 'Oil change' }],
    };
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await s.post('/ask', s.owner, ask())).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  it('records an event with ids, codes and token counts only (no text)', async () => {
    const s = await setup();
    s.ai.answerReply = {
      answerable: true,
      refusal: 'none',
      answer: 'SECRET-ANSWER-TEXT',
      citations: [{ record_id: 'R1', quote: 'Oil change' }],
    };
    await s.post('/ask', s.owner, ask('SECRET-QUESTION-TEXT'));
    const rows = (await s.db.select().from(events).where(eq(events.event, 'garage_ai_asked'))).filter(
      (r) => r.userId === s.owner.id,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.props).toEqual({
      vehicleId: s.vehicleId,
      locale: 'en',
      status: 'answered',
      cited: 1,
      inputTokens: 1000,
      outputTokens: 100,
      ms: expect.any(Number) as number,
    });
    expect(JSON.stringify(rows[0]?.props)).not.toContain('SECRET');
  });
});

describe('My Garage AI: summary (feature 2)', () => {
  it('drops sentences without a valid record id, returns real ids, and caches per records and locale', async () => {
    const s = await setup();
    s.ai.summaryReply = {
      sentences: [
        { text: 'Oil was last changed on 2026-05-01.', record_ids: ['R1'] },
        { text: 'The engine is in perfect health.', record_ids: [] },
        { text: 'The brakes are new.', record_ids: ['R40'] },
        { text: 'Insurance ends on 2026-12-03.', record_ids: ['R2', 'R2'] },
      ],
    };
    const first = (await (
      await s.app.request(s.url('/summary?locale=en'), { headers: s.owner.headers })
    ).json()) as {
      status: string;
      cached: boolean;
      sentences: { text: string; recordIds: string[] }[];
    };
    expect(first.status).toBe('ok');
    expect(first.cached).toBe(false);
    expect(first.sentences.map((x) => x.text)).toEqual([
      'Oil was last changed on 2026-05-01.',
      'Insurance ends on 2026-12-03.',
    ]);
    expect(first.sentences[0]?.recordIds).toEqual([s.rOil]);
    expect(first.sentences[1]?.recordIds).toEqual([s.rIns]);

    const again = (await (
      await s.app.request(s.url('/summary?locale=en'), { headers: s.owner.headers })
    ).json()) as { cached: boolean };
    expect(again.cached).toBe(true);
    expect(s.ai.summaryCalls).toBe(1);
    await s.app.request(s.url('/summary?locale=hi'), { headers: s.owner.headers });
    expect(s.ai.summaryCalls).toBe(2);

    // A changed record changes the hash: no stale summary.
    s.records.addVehicle(
      s.owner.id,
      { id: s.vehicleId, type: 'bike', fuel: 'petrol', make: 'Honda', model: 'Activa', year: 2021 },
      [rec(s.rOil, 'Oil change at 30,000 km'), rec(s.rIns, 'Insurance valid until 2027-12-03', 'paper')],
    );
    await s.app.request(s.url('/summary?locale=en'), { headers: s.owner.headers });
    expect(s.ai.summaryCalls).toBe(3);
  });

  it('is "not_grounded" (cached only briefly) when no sentence cites a record', async () => {
    const s = await setup();
    s.ai.summaryReply = { sentences: [{ text: 'Looks fine.', record_ids: [] }] };
    const body = (await (
      await s.app.request(s.url('/summary?locale=en'), { headers: s.owner.headers })
    ).json()) as {
      status: string;
      sentences: unknown[];
    };
    expect(body).toMatchObject({ status: 'not_grounded', sentences: [] });
    await s.app.request(s.url('/summary?locale=en'), { headers: s.owner.headers });
    expect(s.ai.summaryCalls).toBe(1);
  });

  it('answers "no_records" without calling the model, and rejects an unknown locale', async () => {
    const s = await setup();
    const empty = randomUUID();
    s.records.addVehicle(s.owner.id, {
      id: empty,
      type: 'car',
      fuel: null,
      make: null,
      model: null,
      year: null,
    });
    const body = (await (
      await s.app.request(`/v1/me/garage/${empty}/summary?locale=en`, { headers: s.owner.headers })
    ).json()) as { status: string };
    expect(body.status).toBe('no_records');
    expect(s.ai.summaryCalls).toBe(0);
    expect((await s.app.request(s.url('/summary?locale=fr'), { headers: s.owner.headers })).status).toBe(400);
  });
});

describe('My Garage AI: paper reading (feature 1)', () => {
  it('returns a masked suggestion (last four only) and never the full number', async () => {
    const s = await setup();
    const res = await paperUpload(s);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain('POL-1234-5678-9012-4821');
    expect(text).not.toContain('CG04AB1234');
    const body = JSON.parse(text) as Record<string, unknown>;
    expect(body).toMatchObject({
      aiGenerated: true,
      kind: 'insurance',
      validFrom: '2025-12-04',
      validUntil: '2026-12-03',
      numberLast4: '4821',
      needsReview: [],
      model: 'fast-test',
      retried: false,
    });
    expect((body.facts as { registrationLast4: string }).registrationLast4).toBe('1234');
    expect(s.ai.paperTiers).toEqual(['fast']);
  });

  it('retries once on the stronger model only when kind or the end date is unsure, and keeps the better reading', async () => {
    const s = await setup();
    s.ai.paperReplies = [
      paper({
        valid_until: '2026-12-03',
        confidence: { kind: 0.99, valid_from: 0.9, valid_until: 0.4, issuer: 0.9, number: 0.9 },
      }),
      paper(),
    ];
    const body = (await (await paperUpload(s)).json()) as {
      retried: boolean;
      model: string;
      validUntil: string | null;
      needsReview: string[];
    };
    expect(s.ai.paperTiers).toEqual(['fast', 'strong']);
    expect(body).toMatchObject({
      retried: true,
      model: 'strong-test',
      validUntil: '2026-12-03',
      needsReview: [],
    });
  });

  it('shows low-confidence fields empty and flagged, without retrying for a minor field', async () => {
    const s = await setup();
    s.ai.paperReplies = [
      paper({ confidence: { kind: 0.99, valid_from: 0.9, valid_until: 0.97, issuer: 0.3, number: 0.9 } }),
    ];
    const body = (await (await paperUpload(s)).json()) as { issuer: string | null; needsReview: string[] };
    expect(body.issuer).toBeNull();
    expect(body.needsReview).toEqual(['issuer']);
    expect(s.ai.paperTiers).toEqual(['fast']);
  });

  it('rejects a photo that shows an Aadhaar number, and returns none of its content', async () => {
    const s = await setup();
    s.ai.paperReplies = [paper({ contains_aadhaar: true })];
    const res = await paperUpload(s);
    expect(res.status).toBe(422);
    expect(await code(res)).toBe('PAPER_AADHAAR');
  });

  it('rejects an Aadhaar-shaped number the model put in a text field', async () => {
    const s = await setup();
    s.ai.paperReplies = [paper({ issuer: '1234 5678 9012' })];
    expect((await paperUpload(s)).status).toBe(422);
  });

  it('answers 422 PAPER_UNREADABLE for an unreadable photo and PHOTO_TYPE for a non-image', async () => {
    const s = await setup();
    s.ai.paperReplies = [paper({ legible: false })];
    const res = await paperUpload(s);
    expect(res.status).toBe(422);
    expect(await code(res)).toBe('PAPER_UNREADABLE');
    const bad = await paperUpload(s, s.owner, s.vehicleId, Buffer.from('%PDF-1.4 not an image'));
    expect(bad.status).toBe(422);
    expect(await code(bad)).toBe('PHOTO_TYPE');
  });

  it('flags impossible dates for review instead of returning them', async () => {
    const s = await setup();
    s.ai.paperReplies = [paper({ valid_from: '2026-12-03', valid_until: '2025-12-04' })];
    const body = (await (await paperUpload(s)).json()) as {
      validFrom: string | null;
      validUntil: string | null;
      needsReview: string[];
    };
    expect(body.validFrom).toBeNull();
    expect(body.validUntil).toBeNull();
    expect(body.needsReview).toEqual(expect.arrayContaining(['validFrom', 'validUntil']));
  });

  it('stops at the per-person daily paper limit and records outcome events without numbers', async () => {
    const s = await setup({ limiter: new MemoryRateLimiter(() => 9_000_000) });
    await setSetting(s.db, 'garage_ai.paper_reads_per_user_day', 1);
    try {
      expect((await paperUpload(s)).status).toBe(200);
      const over = await paperUpload(s);
      expect(over.status).toBe(429);
      expect(await code(over)).toBe('GARAGE_AI_DAILY_LIMIT');
      const rows = (await s.db.select().from(events).where(eq(events.event, 'garage_ai_paper_read'))).filter(
        (r) => r.userId === s.owner.id,
      );
      expect(rows).toHaveLength(1);
      expect(JSON.stringify(rows[0]?.props)).not.toContain('4821');
      expect(rows[0]?.props).toMatchObject({ outcome: 'read', kind: 'insurance', retried: false });
    } finally {
      await setSetting(s.db, 'garage_ai.paper_reads_per_user_day', 10);
    }
  });

  it('maps a provider failure to 502', async () => {
    const s = await setup();
    s.ai.paperReplies = [new GarageAiProviderError('truncated')];
    expect((await paperUpload(s)).status).toBe(502);
  });
});

describe('My Garage AI: summary limits (security review)', () => {
  it('stops at the per-person daily summary limit before the site counter is touched', async () => {
    const inner = new MemoryRateLimiter(() => 7_000_000);
    const hits: string[] = [];
    const spy: RateLimiter = {
      hit: (rule, key, weight) => {
        hits.push(rule.name);
        return inner.hit(rule, key, weight);
      },
      reset: (rule, key) => inner.reset(rule, key),
    };
    const s = await setup({ limiter: spy });
    await setSetting(s.db, 'garage_ai.summaries_per_user_day', 2);
    try {
      s.ai.summaryReply = { sentences: [{ text: 'Oil changed.', record_ids: ['R1'] }] };
      const vehicle = {
        id: s.vehicleId,
        type: 'bike',
        fuel: 'petrol',
        make: 'Honda',
        model: 'Activa',
        year: 2021,
      };
      const view = (n: number) => {
        // A changed record per call so the cache never answers.
        s.records.addVehicle(s.owner.id, vehicle, [rec(s.rOil, `Oil change number ${n}`)]);
        return s.app.request(s.url('/summary?locale=en'), { headers: s.owner.headers });
      };
      expect((await view(1)).status).toBe(200);
      expect((await view(2)).status).toBe(200);
      const siteBefore = hits.filter((h) => h === 'garage_ai_site_day').length;
      const over = await view(3);
      expect(over.status).toBe(429);
      expect(await code(over)).toBe('GARAGE_AI_DAILY_LIMIT');
      expect(hits.filter((h) => h === 'garage_ai_site_day').length).toBe(siteBefore);
      expect(s.ai.summaryCalls).toBe(2);
    } finally {
      await setSetting(s.db, 'garage_ai.summaries_per_user_day', 10);
    }
  });

  it('caches a not_grounded result briefly so repeats do not call the model again', async () => {
    const s = await setup();
    s.ai.summaryReply = { sentences: [{ text: 'Looks fine.', record_ids: [] }] };
    for (let i = 0; i < 3; i++)
      await s.app.request(s.url('/summary?locale=en'), { headers: s.owner.headers });
    expect(s.ai.summaryCalls).toBe(1);
  });
});
