/**
 * Speak to type through Sarvam AI (founder 2026-12-20; spec 23 § 10c): `POST /v1/ustaad/dictation`. A fake speech
 * engine stands in for the vendor (no test calls it); the limiter is the in-memory one.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, getGlobalSetting, grantRole, putGlobalSetting } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { grantUstaadEligibilityForTest } from '@mechdost/db/testing';
import { SpeechToTextError, type SpeechToText } from '../src/garage-ai/stt';
import { MemoryRateLimiter } from '../src/rate-limit/limiter';
import { dictationCloudOn, tidyTranscript } from '../src/ustaad/dictation';
import { bearer, buildApp, testDb, type ErrorJson } from './helpers';
import { webmOf } from './webm-fixture';

class FakeStt implements SpeechToText {
  readonly name = 'sarvam' as const;
  transcript = 'clutch plate  ghis gayi hai';
  calls = 0;
  vendorSeconds: number | null = null;
  failWith: Error | null = null;
  transcribe() {
    this.calls += 1;
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve({
      transcript: this.transcript,
      language: 'hi-IN',
      durationSeconds: this.vendorSeconds,
    });
  }
}

let cityId = '';
let adminId = '';
let n = 0;

async function setSetting(key: string, value: unknown) {
  const db = await testDb();
  const before = await getGlobalSetting(db, key);
  await putGlobalSetting(db, { key, value, expectedVersion: before?.version ?? null, staffUserId: adminId });
}

type Ctx = Awaited<ReturnType<typeof buildApp>>;
async function person(ctx: Ctx, member = true) {
  n += 1;
  const id = String(n).padStart(2, '0');
  const phone = `+9197444444${id}`;
  const token = ctx.verifier.add(`token-dictate-00000${id}`, { firebaseUid: `sd-${id}`, phone });
  const user = await ensureUser(ctx.db, {
    firebaseUid: `sd-${id}`,
    phone,
    email: null,
    emailVerified: false,
  });
  if (member) {
    await grantUstaadEligibilityForTest(ctx.db, user.id);
    await grantRole(ctx.db, { userId: user.id, role: 'mechanic', grantedBy: null });
    await ctx.db.insert(s.ustaadMembers).values({
      userId: user.id,
      handle: `mistri_sd_${id}`,
      displayName: `Mistri ${id}`,
      track: 'ustaad',
      level: 'ustaad_pending',
      cityId,
      areaLabel: 'Pandri',
      pincode: '492001',
      workPlace: 'shop',
    });
  }
  return bearer(token);
}

function upload(headers: Record<string, string>, audio: Buffer, seconds?: number): RequestInit {
  const form = new FormData();
  form.set('file', new Blob([new Uint8Array(audio)], { type: 'audio/webm' }), 'clip');
  if (seconds !== undefined) form.set('seconds', String(seconds));
  return { method: 'POST', headers, body: form };
}
const errCode = async (res: Response) => ((await res.json()) as ErrorJson).error.code;

beforeAll(async () => {
  const db = await testDb();
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .onConflictDoNothing()
    .returning();
  const stateId = state?.id ?? (await db.select().from(s.states)).find((x) => x.code === 'CG')?.id ?? '';
  const [city] = await db
    .insert(s.cities)
    .values({ stateId, code: 'RPR', slug: 'raipur', name: 'Raipur', nameHi: 'रायपुर', status: 'live' })
    .onConflictDoNothing()
    .returning();
  cityId = city?.id ?? (await db.select().from(s.cities)).find((x) => x.code === 'RPR')?.id ?? '';
  const admin = await ensureUser(db, {
    firebaseUid: 'sd-admin',
    phone: '+919744400000',
    email: null,
    emailVerified: false,
  });
  adminId = admin.id;
  await setSetting('ustaad.access', 'open');
});

async function on(perMember = 20, minutes = 120) {
  await setSetting('ustaad.media.dictation', true);
  await setSetting('ustaad.media.dictation_per_member_day', perMember);
  await setSetting('ustaad.media.dictation_daily_minutes', minutes);
}

describe('dictation helpers', () => {
  it('is on only with the switch, a Sarvam engine and both caps above 0', () => {
    const stt = new FakeStt();
    const base = {
      'ustaad.media.dictation': true,
      'ustaad.media.dictation_per_member_day': 20,
      'ustaad.media.dictation_daily_minutes': 120,
    };
    expect(dictationCloudOn(stt, base)).toBe(true);
    expect(dictationCloudOn(null, base)).toBe(false);
    expect(dictationCloudOn(stt, { ...base, 'ustaad.media.dictation': false })).toBe(false);
    expect(dictationCloudOn(stt, { ...base, 'ustaad.media.dictation_per_member_day': 0 })).toBe(false);
    expect(dictationCloudOn(stt, { ...base, 'ustaad.media.dictation_daily_minutes': 0 })).toBe(false);
    expect(dictationCloudOn({ name: 'openai', transcribe: () => stt.transcribe() }, base)).toBe(false);
  });

  it('tidies the words for a text box', () => {
    expect(tidyTranscript('  clutch \u0000 plate\n\nghis   gayi ')).toBe('clutch plate ghis gayi');
    expect(tidyTranscript('x'.repeat(2000))).toHaveLength(1000);
  });
});

describe('POST /v1/ustaad/dictation', () => {
  it('is the generic 404 for a non-member, anonymous callers get 401 or 404, and off is 404', async () => {
    await on();
    const stt = new FakeStt();
    const ctx = await buildApp({ speechToText: stt });
    const outsider = await person(ctx, false);
    expect((await ctx.app.request('/v1/ustaad/dictation', upload(outsider, webmOf(3)))).status).toBe(404);
    const anon = await ctx.app.request('/v1/ustaad/dictation', upload({}, webmOf(3)));
    expect([401, 404]).toContain(anon.status);
    const member = await person(ctx);
    await setSetting('ustaad.media.dictation', false);
    expect((await ctx.app.request('/v1/ustaad/dictation', upload(member, webmOf(3)))).status).toBe(404);
    expect(stt.calls).toBe(0);
  });

  it('is 404 without a Sarvam engine on the server (the web falls back to the browser speech)', async () => {
    await on();
    const ctx = await buildApp({ speechToText: null });
    const member = await person(ctx);
    const res = await ctx.app.request('/v1/ustaad/dictation', upload(member, webmOf(3)));
    expect(res.status).toBe(404);
  });

  it('turns a clip into text, counts it, and never echoes anything else', async () => {
    await on(20, 120);
    const stt = new FakeStt();
    const ctx = await buildApp({ speechToText: stt });
    const member = await person(ctx);
    const res = await ctx.app.request('/v1/ustaad/dictation', upload(member, webmOf(8), 8));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toEqual({ text: 'clutch plate ghis gayi hai', remainingToday: 19 });
    expect(stt.calls).toBe(1);
  });

  it('says what the member sees in /me only when the Sarvam path is open', async () => {
    await on();
    const ctx = await buildApp({ speechToText: new FakeStt() });
    const member = await person(ctx);
    const me = (await (await ctx.app.request('/v1/ustaad/me', { headers: member })).json()) as {
      voice: { dictation: boolean; cloud?: boolean };
    };
    expect(me.voice).toMatchObject({ dictation: true, cloud: true });
    await setSetting('ustaad.media.dictation_daily_minutes', 0);
    const ctx2 = await buildApp({ speechToText: new FakeStt() });
    const m2 = await person(ctx2);
    const me2 = (await (await ctx2.app.request('/v1/ustaad/me', { headers: m2 })).json()) as {
      voice: { cloud?: boolean };
    };
    expect(me2.voice.cloud).toBe(false);
  });

  it('refuses over-long, oversized, wrong-type and unreadable audio before any spend', async () => {
    await on();
    const stt = new FakeStt();
    const ctx = await buildApp({ speechToText: stt });
    const member = await person(ctx);
    const long = await ctx.app.request('/v1/ustaad/dictation', upload(member, webmOf(45)));
    expect(long.status).toBe(422);
    expect(await errCode(long)).toBe('VOICE_TOO_LONG');
    const big = await ctx.app.request('/v1/ustaad/dictation', upload(member, webmOf(5, 400_000)));
    expect(big.status).toBe(413);
    const text = await ctx.app.request(
      '/v1/ustaad/dictation',
      upload(member, Buffer.from('not audio at all')),
    );
    expect(text.status).toBe(422);
    const noFile = await ctx.app.request('/v1/ustaad/dictation', {
      method: 'POST',
      headers: member,
      body: JSON.stringify({}),
    });
    expect(noFile.status).toBe(422);
    expect(stt.calls).toBe(0);
  });

  it('stops a member at the daily clip cap and gives the count back when refused', async () => {
    await on(2, 120);
    const stt = new FakeStt();
    const limiter = new MemoryRateLimiter();
    const ctx = await buildApp({ speechToText: stt, rateLimiter: limiter });
    const member = await person(ctx);
    for (let i = 0; i < 2; i += 1)
      expect((await ctx.app.request('/v1/ustaad/dictation', upload(member, webmOf(4)))).status).toBe(200);
    const third = await ctx.app.request('/v1/ustaad/dictation', upload(member, webmOf(4)));
    expect(third.status).toBe(429);
    expect(await errCode(third)).toBe('DICTATION_DAILY_LIMIT');
    expect(stt.calls).toBe(2);
  });

  it('stops the whole site at the daily minutes budget, metered in seconds', async () => {
    await on(20, 1); // 60 seconds for the whole site
    const stt = new FakeStt();
    const ctx = await buildApp({ speechToText: stt, rateLimiter: new MemoryRateLimiter() });
    const a = await person(ctx);
    const b = await person(ctx);
    expect((await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(30)))).status).toBe(200);
    expect((await ctx.app.request('/v1/ustaad/dictation', upload(b, webmOf(30)))).status).toBe(200);
    const over = await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(5)));
    expect(over.status).toBe(429);
    expect(await errCode(over)).toBe('DICTATION_BUDGET');
    expect(stt.calls).toBe(2);
  });

  it('the client claim of a longer clip raises the reservation, never lowers it', async () => {
    await on(20, 1);
    const stt = new FakeStt();
    const ctx = await buildApp({ speechToText: stt, rateLimiter: new MemoryRateLimiter() });
    const a = await person(ctx);
    // 3 s of audio claimed as 30 s reserves 30 s: only one more 30 s clip fits.
    expect((await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(3), 30))).status).toBe(200);
    expect((await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(3), 30))).status).toBe(200);
    expect((await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(3), 30))).status).toBe(429);
  });

  it('gives the unused minutes back when the vendor reports a shorter clip', async () => {
    await on(20, 1);
    const stt = new FakeStt();
    stt.vendorSeconds = 4;
    const ctx = await buildApp({ speechToText: stt, rateLimiter: new MemoryRateLimiter() });
    const a = await person(ctx);
    for (let i = 0; i < 8; i += 1)
      expect((await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(10)))).status).toBe(200);
  });

  it('refunds the reservation when the vendor refused before working, keeps it when it may have run', async () => {
    await on(20, 1);
    const stt = new FakeStt();
    const ctx = await buildApp({ speechToText: stt, rateLimiter: new MemoryRateLimiter() });
    const a = await person(ctx);
    stt.failWith = new SpeechToTextError('provider_error', 400, 'none');
    for (let i = 0; i < 4; i += 1) {
      const res = await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(30)));
      expect(res.status).toBe(502);
    }
    // Refused four times at 30 s each: nothing was spent, so a real clip still fits.
    stt.failWith = null;
    expect((await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(30)))).status).toBe(200);
    // A timeout may have been billed: the reservation stays (billing unknown), so two more clips fill the budget.
    stt.failWith = new SpeechToTextError('provider_error', undefined, 'unknown');
    expect((await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(30)))).status).toBe(502);
    stt.failWith = null;
    const full = await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(30)));
    expect(full.status).toBe(429);
  });

  it('answers empty text when nothing was heard, and still counts the clip', async () => {
    await on(5, 120);
    const stt = new FakeStt();
    stt.transcript = '   ';
    const ctx = await buildApp({ speechToText: stt, rateLimiter: new MemoryRateLimiter() });
    const a = await person(ctx);
    const res = await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(2)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: '', remainingToday: 4 });
  });

  it('limits bursts', async () => {
    await on(200, 5000);
    const ctx = await buildApp({ speechToText: new FakeStt(), rateLimiter: new MemoryRateLimiter() });
    const a = await person(ctx);
    let last = 200;
    for (let i = 0; i < 9; i += 1)
      last = (await ctx.app.request('/v1/ustaad/dictation', upload(a, webmOf(2)))).status;
    expect(last).toBe(429);
  });
});
