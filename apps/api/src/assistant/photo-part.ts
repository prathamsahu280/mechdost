import { globalIntSetting, recordServerEvent, whatsAppPhotoState, type Tx } from '@mechdost/db/repo';
import type { ReplyStyle } from '@mechdost/shared/assistant';
import type { ServerEventProps } from '@mechdost/shared/analytics';
import { log, safeError } from '../logger';
import { PhotoDownloadError, type WhatsAppPhotoDownloader } from '../notify/whatsapp-media';
import { confirmExact, matchPhoto } from './photo-match';
import { prepareForModel, readWithEscalation, type PartPhotoReader, type PhotoRead } from './photo-read';
import { buildPhotoReply, type PhotoReply } from './photo-reply';
import { paiseToMicro, type AssistantRuntime } from './runtime';
import type { AssistantData } from './tools';
import { waText } from './whatsapp-format';

/**
 * The WhatsApp photo lookup for one reply job (founder 2026-12-14: "build it and switch it on"; spec 18 "Photo lookup").
 * Order: per-number daily cap → the day's photo budget → download (memory only) → re-encode → cheap read (stronger read
 * once when unsure) → catalogue match in code → a reply built from catalogue rows. Every failure ends in a fixed
 * "please type the part name or number" reply, never a thrown error (a photo is never retried, so one bad picture cannot
 * cost three model calls). Nothing about the photo is stored or logged: no bytes, no media id or address, no number read;
 * analytics carry codes and counts only.
 */
export interface PhotoLookupDeps {
  download: WhatsAppPhotoDownloader;
  read: PartPhotoReader;
}

/** The result of one photo job: the message to send and what to record. */
export type PhotoResult =
  | { kind: 'reply'; reply: PhotoReply }
  | {
      kind: 'fixed';
      outcome: 'photo_capped' | 'photo_unreadable';
      body: string;
    };

const DAY_MS = 86_400_000;

export interface PhotoJob {
  id: string;
  threadId: string;
  userId: string | null;
  mediaId: string;
}

const bytesBucket = (n: number): 'lt_100k' | '100k_500k' | 'gt_500k' =>
  n < 100_000 ? 'lt_100k' : n <= 500_000 ? '100k_500k' : 'gt_500k';

async function event<
  E extends 'assistant_photo_received' | 'assistant_photo_matched' | 'assistant_photo_capped',
>(db: Tx, userId: string | null, name: E, props: ServerEventProps[E]): Promise<void> {
  try {
    await recordServerEvent(db, name, { userId, props });
  } catch (err) {
    log('warn', 'assistant_photo_event_failed', safeError(err));
  }
}

export async function runPhotoLookup(
  deps: {
    db: Tx;
    runtime: Pick<AssistantRuntime, 'photoSpend'>;
    data: Pick<AssistantData, 'searchProducts' | 'matchPartNumbers' | 'productDetail'>;
    photo: PhotoLookupDeps;
    siteOrigin: string;
    apiOrigin?: string | null | undefined;
  },
  job: PhotoJob,
  ctx: { style: ReplyStyle; locale: 'en' | 'hi'; now: Date },
): Promise<PhotoResult> {
  const { db, runtime, photo } = deps;
  const fixed = (outcome: 'photo_capped' | 'photo_unreadable'): PhotoResult => ({
    kind: 'fixed',
    outcome,
    body: waText(ctx.style, outcome === 'photo_capped' ? 'photo_capped' : 'photo_unreadable'),
  });

  // 1. The per-number daily cap (rows that reached the model in the last 24 hours), then the day's photo budget.
  const perNumber = await globalIntSetting(db, 'whatsapp.ai_photo_per_number_day');
  const state = await whatsAppPhotoState(db, {
    threadId: job.threadId,
    excludeId: job.id,
    since: new Date(ctx.now.getTime() - DAY_MS),
  });
  if (perNumber <= 0 || state.readToday >= perNumber) {
    await event(db, job.userId, 'assistant_photo_capped', { channel: 'whatsapp', reason: 'per_number_day' });
    return fixed('photo_capped');
  }
  const capPaise = await globalIntSetting(db, 'assistant.photo_daily_cost_cap_paise');
  if (!(await runtime.photoSpend.allows(paiseToMicro(capPaise)))) {
    await event(db, job.userId, 'assistant_photo_capped', { channel: 'whatsapp', reason: 'daily_budget' });
    return fixed('photo_capped');
  }

  // 2. The picture: downloaded and re-encoded in memory, dropped when this function returns.
  let image: Buffer;
  try {
    const got = await photo.download(job.mediaId);
    await event(db, job.userId, 'assistant_photo_received', {
      channel: 'whatsapp',
      bytesBucket: bytesBucket(got.bytes.byteLength),
    });
    image = await prepareForModel(got.bytes);
  } catch (err) {
    log('info', 'assistant_photo_unreadable', {
      jobId: job.id,
      stage: 'prepare',
      code: err instanceof PhotoDownloadError ? err.reason : 'decode',
    });
    return fixed('photo_unreadable');
  }

  // 3. The read: cheap model first, the stronger one once when the first read is unsure. A failed call ends the job.
  let read: PhotoRead;
  let tier: 'fast' | 'strong';
  try {
    ({ read, tier } = await readWithEscalation(photo.read, image, {
      mayEscalate: () => runtime.photoSpend.allows(paiseToMicro(capPaise)),
      spent: (micro) => {
        runtime.photoSpend.add(micro);
      },
      onStrongFailed: (err) => {
        log('info', 'assistant_photo_strong_failed', { jobId: job.id, ...safeError(err) });
      },
    }));
  } catch (err) {
    log('warn', 'assistant_photo_read_failed', { jobId: job.id, ...safeError(err) });
    return fixed('photo_unreadable');
  }

  // 4. The catalogue decides (code, not the model), and the reply is built from catalogue rows.
  const first = await matchPhoto(read, deps.data, { locale: ctx.locale, pincode: null });
  // An exact needs two reads that agree (the cheap one and the stronger one): a one-letter misread must not become "the" part.
  const confirmed = await confirmExact(
    first,
    { model: tier, image },
    {
      read: photo.read,
      mayRead: () => runtime.photoSpend.allows(paiseToMicro(capPaise)),
      onError: (err) => {
        log('info', 'assistant_photo_confirm_failed', { jobId: job.id, ...safeError(err) });
      },
    },
  );
  runtime.photoSpend.add(confirmed.costMicroPaise);
  tier = confirmed.model;
  const match = confirmed.match;
  const detail =
    match.tier === 'exact' && deps.data.productDetail
      ? await deps.data.productDetail(match.product.slug, ctx.locale)
      : null;
  const reply = buildPhotoReply(match, ctx.style, {
    origin: deps.siteOrigin,
    apiOrigin: deps.apiOrigin,
    detail,
    notice: !state.noticeSent,
  });
  await event(db, job.userId, 'assistant_photo_matched', {
    channel: 'whatsapp',
    tier: match.tier === 'not_part' ? 'none' : match.tier,
    count: reply.slugs.length,
    model: tier,
  });
  return { kind: 'reply', reply };
}
