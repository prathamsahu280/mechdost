import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { recordServerEvent, readUstaadSettingValues } from '@mechdost/db/repo';
import { VOICE_MAX_BYTES, VOICE_MAX_SECONDS } from '@mechdost/shared/garage-ai-tools';
import { DictationResponseDto } from '@mechdost/shared/ustaad/dto/members';
import { ApiError, errorBody } from '../../errors';
import { log } from '../../logger';
import { requireUstaadMember } from '../../middleware/ustaad-member';
import { TtlCache } from '../../ttl-cache';
import { DICTATION_BURST_RULE, runDictation, type DictationSettings } from '../../ustaad/dictation';
import type { AppDeps, AppEnv } from '../../types';

/**
 * `POST /v1/ustaad/dictation` (founder 2026-12-20; spec 23 § 10c): Speak to type through Sarvam AI. Multipart: `file`
 * (up to 30 s, webm/ogg/mp4 as the voice recorder makes it) and an optional `seconds` claim. Answers `{ text,
 * remainingToday }`. Mounted inside `ustaadRoutes`, so the access gate runs first, then the member guard; off (the admin
 * switch, no Sarvam key or a cap at 0) is the generic 404, so the web falls back to the browser's own speech service.
 * `private, no-store`; audio and words are never stored or logged.
 */
const KEYS = [
  'ustaad.media.dictation',
  'ustaad.media.dictation_per_member_day',
  'ustaad.media.dictation_daily_minutes',
] as const;
const SETTINGS_TTL_MS = 30_000;

const tooLarge = (c: Context) => c.json(errorBody(c, 'PHOTO_TOO_LARGE', 'The recording is too large'), 413);

export function ustaadDictationRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>();
  const settingsCache = new TtlCache<DictationSettings>(SETTINGS_TTL_MS, 1);
  const settingsNow = () => settingsCache.getOrLoad('s', () => readUstaadSettingValues(deps.db, KEYS));

  app.use('/ustaad/dictation', requireUstaadMember(deps));
  app.post(
    '/ustaad/dictation',
    bodyLimit({ maxSize: VOICE_MAX_BYTES + 64 * 1024, onError: tooLarge }),
    async (c) => {
      const member = c.get('ustaadMember');
      if (!member) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      const settings = await settingsNow();
      // Off is answered before anything is read or counted.
      if (settings['ustaad.media.dictation'] !== true || deps.speechToText?.name !== 'sarvam')
        throw new ApiError(404, 'NOT_FOUND', 'Not found');

      const burst = await deps.rateLimiter.hit(DICTATION_BURST_RULE, member.id);
      if (!burst.allowed) {
        c.header('Retry-After', String(Math.max(1, Math.ceil((burst.resetAt - Date.now()) / 1000))));
        throw new ApiError(429, 'RATE_LIMITED', 'Too many requests — please wait a moment and try again');
      }

      if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('multipart/form-data'))
        throw new ApiError(422, 'UPLOAD_TYPE', 'Send the audio as a form upload');
      const form = await c.req.parseBody();
      const file = form.file;
      if (!(file instanceof File)) throw new ApiError(422, 'UPLOAD_TYPE', 'Send a file');
      if (file.size > VOICE_MAX_BYTES)
        throw new ApiError(413, 'PHOTO_TOO_LARGE', 'The recording is too large');
      const claimed = z.coerce
        .number()
        .int()
        .min(1)
        .max(VOICE_MAX_SECONDS)
        .safeParse(typeof form.seconds === 'string' ? form.seconds : '');

      let outcome: Awaited<ReturnType<typeof runDictation>>;
      try {
        outcome = await runDictation({
          stt: deps.speechToText,
          limiter: deps.rateLimiter,
          settings,
          memberId: member.id,
          audio: Buffer.from(await file.arrayBuffer()),
          ...(claimed.success ? { declaredSeconds: claimed.data } : {}),
        });
      } catch (err) {
        if (err instanceof ApiError && err.code === 'DICTATION_UNAVAILABLE') await event('failed', 0, 0, 0);
        throw err;
      }
      await event(
        outcome.status,
        outcome.seconds,
        outcome.text === '' ? 0 : outcome.text.split(' ').length,
        outcome.ms,
      );
      c.header('Cache-Control', 'private, no-store');
      return c.json(
        DictationResponseDto.parse({ text: outcome.text, remainingToday: outcome.remainingToday }),
        200,
      );

      async function event(
        status: 'ok' | 'nothing_heard' | 'failed',
        seconds: number,
        words: number,
        ms: number,
      ) {
        try {
          await recordServerEvent(deps.db, 'ustaad_dictation_transcribed', {
            userId: c.get('auth').user.id,
            props: {
              memberId: member?.id ?? '',
              provider: deps.speechToText?.name ?? 'none',
              status,
              seconds,
              words,
              ms,
            },
          });
        } catch {
          log('warn', 'ustaad_dictation_event_failed', {});
        }
      }
    },
  );
  return app;
}
