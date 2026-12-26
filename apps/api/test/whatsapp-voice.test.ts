/**
 * WhatsApp voice notes (founder 2026-12-26; spec 18 "Voice notes"): a voice note is heard once through Sarvam (a FAKE
 * here) and answered like a typed message.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from '@mechdost/db/testing';
import { events } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { setLogSink } from '../src/logger';
import { createWhatsAppVoiceDownloader, WA_VOICE_MAX_BYTES } from '../src/notify/whatsapp-media';
import { measureVoice } from '../src/garage-ai/voice-audio';
import { MemoryRateLimiter } from '../src/rate-limit/limiter';
import { harness, oggNote, setting, VOICE_MEDIA_ID } from './wa-voice-harness';

const logs: string[] = [];

beforeAll(async () => {
  await setting('whatsapp.ai_autoreply', true);
  await setting('whatsapp.ai_autoreply_test_numbers', []);
  await setting('whatsapp.ai_sales_mode', false);
  await setting('whatsapp.ai_voice', true);
  setLogSink((line) => logs.push(line));
}, 240_000);
afterAll(() => {
  setLogSink((line) => process.stdout.write(`${line}\n`));
});

const rowsOf = async (h: Awaited<ReturnType<typeof harness>>, from: string) => {
  const [thread] = await h.db
    .select()
    .from(s.whatsappAiThreads)
    .where(eq(s.whatsappAiThreads.phone, `+${from}`));
  const rows = await h.db
    .select()
    .from(s.whatsappAiReplies)
    .where(eq(s.whatsappAiReplies.threadId, thread!.id));
  return { thread: thread!, rows: rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()) };
};

describe('voice note download and measure', () => {
  const cfg = { accessToken: 'EAAG-secret-token-123456', apiVersion: 'v23.0' };
  const fake =
    (file: Buffer, size = file.length): typeof fetch =>
    (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      return Promise.resolve(
        url.startsWith('https://graph.facebook.com/')
          ? new Response(JSON.stringify({ url: 'https://lookaside.fbsbx.com/a', file_size: size }))
          : new Response(new Uint8Array(file)),
      );
    };

  it('measures an Ogg Opus note of the shape WhatsApp sends', async () => {
    const note = oggNote(7, 12_000);
    expect(await measureVoice(note)).toEqual({
      ok: true,
      value: { kind: 'ogg', mime: 'audio/ogg', seconds: 7 },
    });
    expect(await createWhatsAppVoiceDownloader(cfg, { fetchImpl: fake(note) })('1111')).toEqual(note);
    expect(await measureVoice(oggNote(31, 12_000))).toEqual({ ok: false, problem: 'too_long' });
  });

  it('refuses another kind of file, a file over the limit and a host that is not Meta', async () => {
    const get = createWhatsAppVoiceDownloader(cfg, { fetchImpl: fake(Buffer.from('ID3 an mp3 file')) });
    await expect(get('1111')).rejects.toMatchObject({ reason: 'bad_type' });
    const big = createWhatsAppVoiceDownloader(cfg, {
      fetchImpl: fake(oggNote(4), WA_VOICE_MAX_BYTES + 1),
    });
    await expect(big('1111')).rejects.toMatchObject({ reason: 'too_large' });
    const evil = createWhatsAppVoiceDownloader(cfg, {
      fetchImpl: () => Promise.resolve(new Response(JSON.stringify({ url: 'https://evil.example.com/a' }))),
    });
    await expect(evil('1111')).rejects.toMatchObject({ reason: 'bad_host' });
  });
});

describe('a voice note on WhatsApp', () => {
  it('Hinglish: the words reach the model, are quoted back, and are history for the next message', async () => {
    const h = await harness();
    const from = h.phone();
    h.heard.say = 'mere bike ka clutch kaise adjust kare';
    await h.voice(from);
    expect(h.downloads).toEqual([VOICE_MEDIA_ID]);
    expect(h.transcriptions).toEqual([4]);
    expect(h.model.seen()).toContain('mere bike ka clutch kaise adjust kare');
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]!.body.startsWith('🎤 "mere bike ka clutch kaise adjust kare"\n')).toBe(true);
    const { rows } = await rowsOf(h, from);
    expect(rows[0]).toMatchObject({
      kind: 'media',
      mediaId: VOICE_MEDIA_ID,
      question: 'mere bike ka clutch kaise adjust kare',
      style: 'hinglish',
      status: 'sent',
      outcome: 'answer',
    });
    // The quote is not part of what we "said".
    expect(rows[0]!.reply).not.toContain('🎤');
    await h.say(from, 'aur kitne ka padega');
    expect(h.model.seen()).toContain('mere bike ka clutch kaise adjust kare');
    expect(h.model.seen()).not.toContain('🎤');
    const sentEvents = await h.db.select().from(events).where(eq(events.event, 'whatsapp_voice_note'));
    expect(sentEvents.at(-1)!.props).toMatchObject({ outcome: 'heard', seconds: 4, vendor: 'sarvam' });
    expect(JSON.stringify(sentEvents)).not.toContain('clutch');
    expect(logs.join('\n')).not.toMatch(new RegExp(`clutch|${from}|${VOICE_MEDIA_ID}`, 'u'));
  });

  it('Hindi: answered in Hindi', async () => {
    const h = await harness();
    const from = h.phone();
    h.heard.say = 'मेरी गाड़ी का क्लच कैसे ठीक करें';
    await h.voice(from);
    expect(h.model.seen()).toContain('क्लच कैसे ठीक करें');
    expect((await rowsOf(h, from)).rows[0]!.style).toBe('hi');
  });

  it('a long transcript is cut in the quote, and a link in it is never tappable', async () => {
    const h = await harness();
    h.heard.say = `evil.example.com ${'clutch plate badalna hai '.repeat(10)}`;
    await h.voice(h.phone());
    const quote = h.sent[0]!.body.split('\n')[0]!;
    expect(quote.length).toBeLessThanOrEqual(85);
    expect(quote).not.toContain('example.com');
  });

  it('spoken "agent se baat karao": pause, acknowledgement, and a ticket that holds the words', async () => {
    const h = await harness();
    const from = h.phone();
    h.heard.say = 'agent se baat karao';
    await h.voice(from);
    await h.tick();
    expect(h.model.calls).toHaveLength(0);
    expect(h.sent[0]!.body).toContain('MechDost team');
    const { thread, rows } = await rowsOf(h, from);
    expect(thread.pauseReason).toBe('customer_asked');
    expect(rows[0]).toMatchObject({ outcome: 'handoff_ack', status: 'sent' });
    const bodies = (await h.db.select().from(s.ticketMessages)).map((m) => m.body);
    expect(bodies).toContain('🎤 agent se baat karao');
  });

  it('spoken "agent" with tickets off: no pause, no ticket, no promise', async () => {
    await setting('whatsapp.ai_tickets', false);
    const h = await harness();
    const from = h.phone();
    h.heard.say = 'agent se baat karao';
    const tickets = (await h.db.select().from(s.supportTickets)).length;
    await h.voice(from);
    await h.tick();
    expect(h.sent[0]!.body).toContain('7978776551 par call karein');
    expect((await rowsOf(h, from)).thread.pausedUntil).toBeNull();
    expect(await h.db.select().from(s.supportTickets)).toHaveLength(tickets);
    await setting('whatsapp.ai_tickets', true);
  });

  it('too long: asks for a shorter one and never calls the engine', async () => {
    const h = await harness();
    h.heard.seconds = 45;
    await h.voice(h.phone());
    expect(h.sent[0]!.body).toContain('too long');
    h.heard.download = 'too_large';
    await h.voice(h.phone());
    expect(h.sent[1]!.body).toContain('too long');
    expect(h.transcriptions).toHaveLength(0);
  });

  it('silence and download failures ask again, once per gap', async () => {
    const h = await harness();
    const from = h.phone();
    h.heard.say = ' . ';
    await h.voice(from);
    expect(h.sent[0]!.body).toContain("couldn't hear");
    await h.voice(from);
    expect(h.sent).toHaveLength(1);
    expect((await rowsOf(h, from)).rows.at(-1)!.outcome).toBe('media_throttled');
    for (const reason of ['not_found', 'bad_host', 'network'] as const) {
      h.heard.download = reason;
      await h.voice(h.phone());
      expect(h.sent.at(-1)!.body).toContain("couldn't hear");
    }
    expect(h.model.calls).toHaveLength(0);
  });

  it('a refusal by the engine (4xx) gives the clip back; a lost or broken answer keeps it', async () => {
    await setting('whatsapp.ai_voice_per_number_day', 1);
    const h = await harness({ limiter: new MemoryRateLimiter() });
    const refused = h.phone();
    h.heard.fail = 'none';
    await h.voice(refused);
    delete h.heard.fail;
    await h.voice(refused);
    expect(h.transcriptions).toHaveLength(2);
    expect(h.sent.at(-1)!.body).toContain('🎤');

    const lost = h.phone();
    h.heard.fail = 'unknown';
    await h.voice(lost);
    delete h.heard.fail;
    await h.voice(lost);
    expect(h.transcriptions).toHaveLength(3);
    const outcomes = await h.db.select().from(events).where(eq(events.event, 'whatsapp_voice_note'));
    expect(outcomes.at(-1)!.props).toMatchObject({ outcome: 'number_limit' });
    await setting('whatsapp.ai_voice_per_number_day', 20);
  });

  it('the site-wide minutes are a hard stop', async () => {
    await setting('whatsapp.ai_voice_daily_minutes', 1);
    const h = await harness();
    h.heard.seconds = 29;
    await h.voice(h.phone());
    await h.voice(h.phone());
    await h.voice(h.phone());
    expect(h.transcriptions).toHaveLength(2);
    expect(h.sent.at(-1)!.body).toContain("couldn't hear");
    await setting('whatsapp.ai_voice_daily_minutes', 60);
  });

  it('counts the seconds the engine billed, not the shorter length a file declares', async () => {
    await setting('whatsapp.ai_voice_daily_minutes', 1);
    const h = await harness();
    h.heard.seconds = 5;
    h.heard.billed = 30;
    await h.voice(h.phone());
    await h.voice(h.phone());
    await h.voice(h.phone());
    expect(h.transcriptions).toHaveLength(2);
    // Billed less than it measured: the rest goes back.
    const short = await harness();
    short.heard.seconds = 29;
    short.heard.billed = 2;
    for (let i = 0; i < 3; i += 1) await short.voice(short.phone());
    expect(short.transcriptions).toHaveLength(3);
    await setting('whatsapp.ai_voice_daily_minutes', 60);
  });

  it('switched off or without a key: exactly the old reply, no id stored, nothing downloaded', async () => {
    const noKey = await harness({ noVoice: true });
    await noKey.voice(noKey.phone());
    expect(noKey.sent[0]!.body).toContain('I can only read typed messages for now');
    await setting('whatsapp.ai_voice', false);
    const h = await harness();
    const from = h.phone();
    await h.voice(from);
    expect(h.sent[0]!.body).toContain('I can only read typed messages for now');
    expect(h.downloads).toHaveLength(0);
    expect((await rowsOf(h, from)).rows[0]).toMatchObject({ kind: 'media', mediaId: null });
    await setting('whatsapp.ai_voice', true);
  });

  it('other media with voice on: the reply names voice notes, and no id is stored', async () => {
    const h = await harness();
    const from = h.phone();
    await h.webhook(from, { type: 'video', video: { id: '123', mime_type: 'video/mp4' } });
    await h.tick();
    expect(h.sent[0]!.body).toContain('voice note');
    expect((await rowsOf(h, from)).rows[0]!.mediaId).toBeNull();
  });

  it('a failure after the words are heard does not transcribe again on the retry', async () => {
    const limiter = new MemoryRateLimiter();
    let broke = false;
    const hit = limiter.hit.bind(limiter);
    limiter.hit = (rule, key, cost) => {
      if (rule.name === 'assistant_day' && !broke) {
        broke = true;
        return Promise.reject(new Error('store fell over'));
      }
      return hit(rule, key, cost);
    };
    const h = await harness({ limiter });
    const from = h.phone();
    h.heard.say = 'mere bike ka clutch kaise adjust kare';
    // The reply run takes the retried job again straight away.
    await h.voice(from);
    expect(broke).toBe(true);
    expect(h.transcriptions).toHaveLength(1);
    expect(h.downloads).toHaveLength(1);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]!.body).toContain('🎤');
  });
});
