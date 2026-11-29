import {
  cityIdForUser,
  garagePartCodes,
  globalIntSetting,
  recordServerEvent,
  savePhotoSignal,
  typicalPrices,
  workshopRequestForAi,
  type Tx,
  type TypicalPrice,
  type WorkshopAiRequest,
} from '@mechdost/db/repo';
import type { ServerEventProps } from '@mechdost/shared/analytics';
import type { GarageAiFeature } from '@mechdost/shared/garage-ai';
import {
  QUOTE_MAX_LINES,
  type GarageAiMessageDraftDto,
  type GarageAiPhotoCheckDto,
  type GarageAiQuoteCheckDto,
  type GarageAiQuoteLineDto,
  type GarageAiUpsellResultDto,
  type GarageAiVoiceCardDto,
} from '@mechdost/shared/garage-ai-tools';
import { VOICE_MAX_SECONDS } from '@mechdost/shared/garage-ai-tools';
import { istDateString } from '@mechdost/shared/time';
import en from '@mechdost/shared/i18n/en.json';
import { ApiError } from '../errors';
import { log } from '../logger';
import type { RateLimiter } from '../rate-limit/limiter';
import {
  chargeDailyLimits,
  type BudgetReservation,
  estimateCostMicroPaise,
  featureSwitchedOn,
  IMAGE_TOKENS_ESTIMATE,
  reserveVehicleBudget,
  reserveWorkshopBudget,
  usageCostMicroPaise,
} from './limits';
import { maskNumbers } from './mask';
import { PdfReadError, type PdfReader } from './pdf-reader';
import {
  GARAGE_AI_TOOL_MAX_TOKENS,
  type EstimateSource,
  type GarageAiTools,
  type RawEstimateDto,
} from './provider-tools';
import { GarageAiProviderError, type AiResult, type AiUsage, type GarageAiTier } from './provider';
import type { GarageRecords, GarageVehicleFacts } from './records';
import {
  keytermsFrom,
  SpeechToTextError,
  STT_BRANDS,
  STT_MICRO_PAISE_PER_MINUTE,
  type SpeechToText,
} from './stt';
import { measureVoice } from './voice-audio';
import {
  PDF_MAX_BYTES,
  PDF_MAX_PAGES,
  clampQty,
  cleanLine,
  countPdfPages,
  compareUnitPrice,
  dueParts,
  fillTemplate,
  rewordIsSafe,
  unitPaiseOf,
  upsellNotes,
} from './tools-rules';

/**
 * My Garage AI, second batch (founder 2026-11-29): quote check, upsell guard, message draft, photo part check, voice
 * job card. All off until the admin switches each one on (and GARAGE_AI_ENABLED, the key, the person's consent).
 * The model reads, maps and rewords; every verdict, range, note, name and number is computed here. Nothing is saved
 * except the append-only estimated photo signal; prompts, photos, audio, transcripts and answers are never logged.
 */
export interface GarageAiToolsDeps {
  db: Tx;
  rateLimiter: RateLimiter;
  tools: GarageAiTools;
  records: GarageRecords;
  /** `null` = no speech vendor configured: the voice card answers 503. */
  stt: SpeechToText | null;
  /** Poppler reader for quote PDFs; `null` = no poppler here: a PDF is refused with "send a photo". */
  pdfReader?: PdfReader | null;
  defaultCityCode: string;
  now?: () => Date;
}

const nowOf = (d: GarageAiToolsDeps) => (d.now ?? (() => new Date()))();
const today = (d: GarageAiToolsDeps) => istDateString(nowOf(d));
const NO_USAGE: AiUsage = { inputTokens: 0, outputTokens: 0 };
const off = () => new ApiError(503, 'GARAGE_AI_FEATURE_OFF', 'This AI feature is switched off');
const unavailable = () => new ApiError(502, 'GARAGE_AI_UNAVAILABLE', 'AI help could not answer right now');

type ToolEvent =
  | 'garage_ai_quote_checked'
  | 'garage_ai_upsell_checked'
  | 'garage_ai_message_drafted'
  | 'garage_ai_photo_checked'
  | 'garage_ai_voice_card';

async function track<E extends ToolEvent>(
  deps: GarageAiToolsDeps,
  userId: string,
  event: E,
  props: ServerEventProps[E],
): Promise<void> {
  try {
    await recordServerEvent(deps.db, event, { userId, props });
  } catch {
    log('warn', 'garage_ai_event_failed', { event });
  }
}

/** One model call: logged by model, tokens and time only; a provider failure is the same 502 for every feature. */
async function run<T>(
  feature: GarageAiFeature,
  tier: GarageAiTier,
  fn: () => Promise<AiResult<T>>,
  budget?: BudgetReservation,
  /** Cost already spent in the same reservation (the speech vendor, for the voice card). */
  spent = 0,
): Promise<AiResult<T> & { ms: number }> {
  const started = performance.now();
  try {
    const out = await fn();
    // Charge what the call really used (input and output tokens) and give back the rest of the reservation.
    await budget?.settle(spent + usageCostMicroPaise(tier, out.usage));
    const ms = Math.round(performance.now() - started);
    log('info', 'garage_ai_call', {
      feature,
      model: out.model,
      inputTokens: out.usage.inputTokens,
      outputTokens: out.usage.outputTokens,
      costMicroPaise: usageCostMicroPaise(tier, out.usage),
      ms,
    });
    return { ...out, ms };
  } catch (err) {
    if (err instanceof GarageAiProviderError) {
      if (err.reason === 'too_large') {
        // The free pre-check measured more than we allow: nothing was billed, so the reservation goes back.
        await budget?.settle(spent);
        throw new ApiError(
          422,
          'PDF_TOO_LONG',
          'This quote is too long to read; send a photo of the main page',
        );
      }
      // Refund only what was never billed (no connection, a 429 or a 4xx); charge the reported usage when the
      // provider answered but the answer was unusable; keep the whole reservation when it may have run.
      if (err.billing === 'none') await budget?.settle(spent);
      else if (err.billing === 'usage' && err.usage)
        await budget?.settle(spent + usageCostMicroPaise(tier, err.usage));
      log('warn', 'garage_ai_provider_failed', {
        feature,
        reason: err.reason,
        upstreamStatus: err.upstreamStatus,
      });
      throw unavailable();
    }
    throw err;
  }
}

// ── Access ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** The customer's own vehicle: switch on, vehicle theirs (404 otherwise), consent given. */
export async function ownerAccess(
  deps: GarageAiToolsDeps,
  feature: GarageAiFeature,
  userId: string,
  vehicleId: string,
): Promise<GarageVehicleFacts> {
  if (!(await featureSwitchedOn(deps.db, feature))) throw off();
  const vehicle = await deps.records.vehicleFor(userId, vehicleId);
  if (!vehicle) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  if (deps.records.hasAiConsent && !(await deps.records.hasAiConsent(userId)))
    throw new ApiError(403, 'GARAGE_AI_CONSENT_REQUIRED', 'Turn on AI help for your vehicle records first');
  return vehicle;
}

/**
 * A workshop's own open job: switch on, the job belongs to one of its workshops (404 otherwise) and the CUSTOMER has
 * given the AI consent (their records are what the feature reads; a booking is not that consent).
 */
export async function workshopAccess(
  deps: GarageAiToolsDeps,
  feature: GarageAiFeature,
  input: { code: string; workshopIds: readonly string[] },
): Promise<WorkshopAiRequest> {
  if (!(await featureSwitchedOn(deps.db, feature))) throw off();
  const req = await workshopRequestForAi(deps.db, input);
  if (deps.records.hasAiConsent && !(await deps.records.hasAiConsent(req.ownerId)))
    throw new ApiError(
      403,
      'GARAGE_AI_CONSENT_REQUIRED',
      'The customer has not turned on AI help for their records',
    );
  return req;
}

const catalogueCodes = (deps: GarageAiToolsDeps) => garagePartCodes(deps.db);

// ── 1 + 2. Quote check and upsell guard ────────────────────────────────────────────────────────────────────────

interface MappedLine {
  description: string;
  qty: number;
  unitPaise: number | null;
  serviceKey: string | null;
  partCode: string | null;
}

/** Lines as the model read them, held to the codes we offered it (anything else is null), text masked. */
function mapLines(raw: RawEstimateDto, serviceKeys: Set<string>, partCodes: Set<string>): MappedLine[] {
  return raw.lines
    .slice(0, QUOTE_MAX_LINES)
    .map((l) => ({
      description: cleanLine(l.description),
      qty: clampQty(l.qty),
      unitPaise: unitPaiseOf(l),
      serviceKey: l.service_key && serviceKeys.has(l.service_key) ? l.service_key : null,
      partCode: l.part_code && partCodes.has(l.part_code) ? l.part_code : null,
    }))
    .filter((l) => l.description.length >= 2);
}

/** Reservation for one estimate read: `images` model-sized images (after our downscale) plus `chars` of text. */
const estimateCost = (images: number, chars: number) =>
  estimateCostMicroPaise({
    tier: 'fast',
    chars,
    imageTokens: IMAGE_TOKENS_ESTIMATE * images,
    maxOutputTokens: GARAGE_AI_TOOL_MAX_TOKENS.estimate,
  });

/** What the route hands over: a PDF carries no page count, the service counts it. */
export type QuoteInput =
  { kind: 'text'; text: string } | { kind: 'image'; image: Buffer } | { kind: 'pdf'; pdf: Buffer };

/**
 * What the model is allowed to see: typed (masked) text, one downscaled photo, or, for a PDF, the text or the (at most
 * three) page images poppler made. A PDF that cannot be read gives the reservation back and a friendly refusal.
 */
async function sourceForModel(
  deps: GarageAiToolsDeps,
  source: QuoteInput,
  maskedText: string,
  budget: BudgetReservation,
): Promise<EstimateSource> {
  if (source.kind === 'text') return { kind: 'text', text: maskedText };
  if (source.kind === 'image') return source;
  try {
    if (!deps.pdfReader) throw new PdfReadError('unavailable');
    const read = await deps.pdfReader.read(source.pdf);
    return read.kind === 'text'
      ? { kind: 'text', text: maskNumbers(read.text) }
      : { kind: 'pages', pages: read.images.slice(0, PDF_MAX_PAGES) };
  } catch (err) {
    await budget.settle(0); // nothing reached a model: give the reservation back
    if (err instanceof PdfReadError) {
      log('warn', 'garage_ai_pdf_read_failed', { reason: err.reason });
      throw new ApiError(422, 'PDF_UNREADABLE', 'We could not read the pages of this PDF');
    }
    throw err;
  }
}

export async function checkQuote(
  deps: GarageAiToolsDeps,
  input: { userId: string; vehicle: GarageVehicleFacts; source: QuoteInput },
): Promise<GarageAiQuoteCheckDto> {
  const { userId, vehicle, source } = input;
  const text = source.kind === 'text' ? maskNumbers(source.text) : '';
  // A PDF is bounded by BYTES first (the cost never rests on our page count, which a crafted file can fool): over the
  // small cap is refused with the same friendly words as too many pages. Then the structural refusals and the page
  // count as one more refusal rule.
  if (source.kind === 'pdf') {
    if (source.pdf.length > PDF_MAX_BYTES)
      throw new ApiError(422, 'PDF_TOO_LONG', `Send a PDF of at most ${String(PDF_MAX_PAGES)} small pages`);
    const pages = countPdfPages(source.pdf);
    if (pages === null) throw new ApiError(422, 'PDF_UNREADABLE', 'We could not read the pages of this PDF');
    if (pages > PDF_MAX_PAGES)
      throw new ApiError(422, 'PDF_TOO_LONG', `Send a PDF of at most ${String(PDF_MAX_PAGES)} pages`);
    // No poppler on this machine: the same friendly refusal as an unreadable file ("send a photo").
    if (!deps.pdfReader) throw new ApiError(422, 'PDF_UNREADABLE', 'We could not read the pages of this PDF');
  }
  await chargeDailyLimits(deps, 'quote_check', userId);
  // Reserve the true worst case: three model-sized page images for a PDF (whatever the file claims, because the model
  // only ever sees pages WE rendered), one for a photo, the text for typed text. The real usage settles it afterwards.
  const images = source.kind === 'text' ? 0 : source.kind === 'image' ? 1 : PDF_MAX_PAGES;
  const budget = await reserveVehicleBudget(deps, vehicle.id, estimateCost(images, text.length));
  const sent = await sourceForModel(deps, source, text, budget);

  const minSamples = await globalIntSetting(deps.db, 'garage_ai.quote_min_samples');
  const cityId = await cityIdForUser(deps.db, userId, deps.defaultCityCode);
  const typical: Map<string, TypicalPrice> = cityId
    ? await typicalPrices(deps.db, { cityId, minSamples })
    : new Map<string, TypicalPrice>();
  const partList = await catalogueCodes(deps);
  const out = await run(
    'quote_check',
    'fast',
    () => deps.tools.readEstimate({ source: sent, serviceKeys: [...typical.keys()], partCodes: partList }),
    budget,
  );
  const mapped = out.data.legible
    ? mapLines(out.data, new Set(typical.keys()), new Set(partList.map((p) => p.code)))
    : [];

  // Upsell notes ride along only when that feature is on too; they are rules over the person's own records.
  const garage =
    mapped.length > 0 && (await featureSwitchedOn(deps.db, 'upsell_guard')) && deps.records.snapshotFor
      ? await deps.records.snapshotFor(userId, vehicle.id)
      : null;
  const lines: GarageAiQuoteLineDto[] = mapped.map((l) => {
    const cmp = compareUnitPrice(l.unitPaise, l.serviceKey ? typical.get(l.serviceKey) : undefined);
    return {
      description: l.description,
      qty: l.qty,
      unitPaise: l.unitPaise,
      serviceKey: l.serviceKey,
      verdict: cmp.verdict,
      typical: cmp.typical
        ? {
            lowPaise: cmp.typical.lowPaise,
            medianPaise: cmp.typical.medianPaise,
            highPaise: cmp.typical.highPaise,
            sample: cmp.typical.sample,
          }
        : null,
      upsell: garage ? upsellNotes(l.partCode, garage, today(deps)) : [],
    };
  });
  await track(deps, userId, 'garage_ai_quote_checked', {
    vehicleId: vehicle.id,
    source: source.kind,
    lines: lines.length,
    compared: lines.filter((l) => l.typical !== null).length,
    upsellNotes: lines.reduce((n, l) => n + l.upsell.length, 0),
    inputTokens: out.usage.inputTokens,
    outputTokens: out.usage.outputTokens,
    ms: out.ms,
  });
  return { aiGenerated: true, status: lines.length > 0 ? 'ok' : 'no_lines', lines, model: out.model };
}

/** Workshop side: the job's own estimate lines against the customer's records. Notes only; never blocks a job. */
export async function workshopUpsellCheck(
  deps: GarageAiToolsDeps,
  input: { userId: string; request: WorkshopAiRequest },
): Promise<GarageAiUpsellResultDto> {
  const { userId, request } = input;
  if (request.vehicleId === null || !deps.records.snapshotFor)
    return { aiGenerated: true, status: 'no_vehicle', lines: [] };
  const garage = await deps.records.snapshotFor(request.ownerId, request.vehicleId);
  if (!garage) return { aiGenerated: true, status: 'no_vehicle', lines: [] };
  if (request.estimateLines.length === 0) return { aiGenerated: true, status: 'no_lines', lines: [] };

  await chargeDailyLimits(deps, 'upsell_guard', userId);
  const text = request.estimateLines.map((l) => maskNumbers(l.description)).join('\n');
  const budget = await reserveWorkshopBudget(deps, request.workshopId, estimateCost(0, text.length));
  const partList = await catalogueCodes(deps);
  const out = await run(
    'upsell_guard',
    'fast',
    () => deps.tools.readEstimate({ source: { kind: 'text', text }, serviceKeys: [], partCodes: partList }),
    budget,
  );
  const mapped = mapLines(out.data, new Set(), new Set(partList.map((p) => p.code)));
  const lines = mapped.map((l) => ({
    description: l.description,
    upsell: upsellNotes(l.partCode, garage, today(deps)),
  }));
  await track(deps, userId, 'garage_ai_upsell_checked', {
    requestId: request.requestId,
    lines: lines.length,
    notes: lines.reduce((n, l) => n + l.upsell.length, 0),
    inputTokens: out.usage.inputTokens,
    outputTokens: out.usage.outputTokens,
    ms: out.ms,
  });
  return { aiGenerated: true, status: lines.length > 0 ? 'ok' : 'no_lines', lines };
}

// ── 3. Message draft ────────────────────────────────────────────────────────────────────────────────────────────

const TEMPLATE_KEY = { en: 'draftEn', hi: 'draftHi', hinglish: 'draftHinglish' } as const;

export async function draftMessage(
  deps: GarageAiToolsDeps,
  input: {
    userId: string;
    request: WorkshopAiRequest;
    channel: 'whatsapp' | 'sms' | 'email';
    language: 'en' | 'hi' | 'hinglish';
  },
): Promise<GarageAiMessageDraftDto> {
  const { userId, request, channel, language } = input;
  const garage =
    request.vehicleId !== null && deps.records.snapshotFor
      ? await deps.records.snapshotFor(request.ownerId, request.vehicleId)
      : null;
  const due = garage ? dueParts(garage, language === 'hi' ? 'hi' : 'en') : [];
  const event = (status: 'drafted' | 'nothing_due', reworded: boolean, usage: AiUsage, ms: number) =>
    track(deps, userId, 'garage_ai_message_drafted', {
      requestId: request.requestId,
      channel,
      language,
      status,
      reworded,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      ms,
    });
  if (due.length === 0) {
    await event('nothing_due', false, NO_USAGE, 0);
    return {
      aiGenerated: true,
      status: 'nothing_due',
      channel,
      language,
      text: '',
      reworded: false,
      dueParts: [],
    };
  }

  const template = en.garageAiTools[TEMPLATE_KEY[language]];
  const values = {
    name: request.customerFirstName ?? (language === 'hi' ? 'ग्राहक' : 'there'),
    vehicle: request.vehicleText,
    work: due.map((d) => d.name).join(', '),
    workshop: request.workshopName ?? 'MechDost',
  };
  let text = fillTemplate(template, values);
  let reworded = false;
  await chargeDailyLimits(deps, 'message_draft', userId);
  const budget = await reserveWorkshopBudget(
    deps,
    request.workshopId,
    estimateCostMicroPaise({
      tier: 'fast',
      chars: template.length,
      maxOutputTokens: GARAGE_AI_TOOL_MAX_TOKENS.reword,
    }),
  );
  const out = await run(
    'message_draft',
    'fast',
    () => deps.tools.reword({ template, language, channel }),
    budget,
  );
  // The model only sees the template with its placeholders; it never sees the name, vehicle or work.
  if (rewordIsSafe(template, out.data.text)) {
    text = fillTemplate(out.data.text, values);
    reworded = true;
  }
  await event('drafted', reworded, out.usage, out.ms);
  return {
    aiGenerated: true,
    status: 'drafted',
    channel,
    language,
    text,
    reworded,
    dueParts: due.map((d) => d.code),
  };
}

// ── 4. Photo part check ─────────────────────────────────────────────────────────────────────────────────────────

const WEAR_OBSERVATIONS = new Set([
  'tread_looks_low',
  'sidewall_crack_visible',
  'uneven_wear_visible',
  'pad_looks_thin',
  'disc_scoring_visible',
  'corrosion_visible',
  'leak_or_residue_visible',
]);

export async function checkPhoto(
  deps: GarageAiToolsDeps,
  input: {
    userId: string;
    by: 'owner' | 'workshop';
    vehicleId: string | null;
    request: WorkshopAiRequest | null;
    family: 'tyre' | 'brake' | 'battery_terminal';
    image: Buffer;
  },
): Promise<GarageAiPhotoCheckDto> {
  const { userId, by, vehicleId, request, family, image } = input;
  await chargeDailyLimits(deps, 'photo_check', userId);
  const cost = estimateCostMicroPaise({
    tier: 'strong',
    chars: 0,
    imageTokens: IMAGE_TOKENS_ESTIMATE,
    maxOutputTokens: GARAGE_AI_TOOL_MAX_TOKENS.photo,
  });
  const budget = request
    ? await reserveWorkshopBudget(deps, request.workshopId, cost)
    : vehicleId
      ? await reserveVehicleBudget(deps, vehicleId, cost)
      : undefined;
  const out = await run('photo_check', 'strong', () => deps.tools.checkPhoto({ image, family }), budget);

  // The wording is a code, and the rules are here: doubt is "cannot tell"; "looks fine" needs a clear photo and no
  // sign of wear; "looks worn" needs a sign it can name. It is never a measurement and never sets a part to Good.
  const observations = [...new Set(out.data.observations)].slice(0, 4);
  const wear = observations.some((o) => WEAR_OBSERVATIONS.has(o));
  let verdict = out.data.verdict;
  if (!out.data.photo_clear) verdict = 'cannot_tell';
  if (verdict === 'looks_worn' && !wear) verdict = 'cannot_tell';
  if (verdict === 'looks_fine' && (wear || observations.length > 0)) verdict = 'cannot_tell';
  const shown =
    verdict === 'cannot_tell' && observations.length === 0 ? (['photo_unclear'] as const) : observations;

  const signalId =
    vehicleId === null
      ? null
      : await savePhotoSignal(deps.db, {
          vehicleId,
          requestId: request?.requestId ?? null,
          workshopId: request?.workshopId ?? null,
          userId,
          source: by,
          family,
          verdict,
          observations: [...shown],
          model: out.model,
        });
  await track(deps, userId, 'garage_ai_photo_checked', {
    vehicleId,
    by,
    family,
    verdict,
    model: out.model,
    inputTokens: out.usage.inputTokens,
    outputTokens: out.usage.outputTokens,
    ms: out.ms,
  });
  return {
    aiGenerated: true,
    family,
    verdict,
    observations: [...shown],
    estimated: true,
    signalId,
    model: out.model,
  };
}

// ── 5. Voice job card ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * Audio goes to the speech vendor once, from memory, and is dropped: it is not stored (decision 2026-11-29: the raw
 * audio is not kept after the transcript exists; the card is the record). Prices never come from speech.
 */
export async function voiceJobCard(
  deps: GarageAiToolsDeps,
  input: { userId: string; request: WorkshopAiRequest; audio: Buffer; declaredSeconds?: number },
): Promise<GarageAiVoiceCardDto> {
  const { userId, request, audio } = input;
  const stt = deps.stt;
  if (!stt) throw new ApiError(503, 'GARAGE_AI_DISABLED', 'Voice notes are not available right now');
  // The length is measured from the audio container on the server (security review 2026-11-29): the client's number
  // can only raise the reservation. Too long, unreadable or padded audio is refused before anything is spent.
  const measured = await measureVoice(audio);
  if (!measured.ok) {
    throw measured.problem === 'too_long'
      ? new ApiError(422, 'VOICE_TOO_LONG', `A voice note is at most ${String(VOICE_MAX_SECONDS)} seconds`)
      : measured.problem === 'type'
        ? new ApiError(422, 'UPLOAD_TYPE', 'Send the voice note as webm, ogg or mp4 audio')
        : new ApiError(422, 'VOICE_UNREADABLE', 'We could not read the length of this voice note');
  }
  const { mime } = measured.value;
  const billed = Math.max(measured.value.seconds, input.declaredSeconds ?? 0);
  if (billed > VOICE_MAX_SECONDS)
    throw new ApiError(422, 'VOICE_TOO_LONG', `A voice note is at most ${String(VOICE_MAX_SECONDS)} seconds`);
  await chargeDailyLimits(deps, 'voice_card', userId);
  const perMinute = STT_MICRO_PAISE_PER_MINUTE[stt.name];
  const llmReserve = estimateCostMicroPaise({
    tier: 'fast',
    chars: 600,
    maxOutputTokens: GARAGE_AI_TOOL_MAX_TOKENS.voice,
  });
  const budget = await reserveWorkshopBudget(
    deps,
    request.workshopId,
    Math.ceil((billed / 60) * perMinute) + llmReserve,
  );

  const started = performance.now();
  let heard: string;
  let sttSeconds = billed;
  try {
    // The workshop's own vocabulary biases the engine (Sarvam keyterms: part names and the usual brands).
    const keyterms = keytermsFrom([...STT_BRANDS, ...(await catalogueCodes(deps)).map((p) => p.nameEn)]);
    const result = await stt.transcribe({ audio, mime, seconds: billed, keyterms });
    heard = result.transcript;
    // The vendor's own duration, when it reports one, is what it bills: reconcile with that.
    if (typeof result.durationSeconds === 'number' && result.durationSeconds >= 0)
      sttSeconds = result.durationSeconds;
  } catch (err) {
    if (err instanceof SpeechToTextError) {
      // Refund only when the vendor never did the work; keep the whole reservation when it may have.
      if (err.billing === 'none') await budget.settle(0);
      else if (err.billing === 'answered') await budget.settle(Math.ceil((billed / 60) * perMinute));
      log('warn', 'garage_ai_stt_failed', {
        provider: stt.name,
        reason: err.reason,
        upstreamStatus: err.upstreamStatus,
      });
      throw unavailable();
    }
    throw err;
  }
  const sttActual = Math.ceil((sttSeconds / 60) * perMinute);
  const transcript = maskNumbers(
    heard
      .replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  ).slice(0, 2000);
  const event = (status: 'ok' | 'nothing_heard', lines: number, matched: number, usage: AiUsage) =>
    track(deps, userId, 'garage_ai_voice_card', {
      requestId: request.requestId,
      provider: stt.name,
      status,
      seconds: billed,
      lines,
      matched,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      ms: Math.round(performance.now() - started),
    });
  if (transcript.length < 3) {
    await budget.settle(sttActual);
    await event('nothing_heard', 0, 0, NO_USAGE);
    return { aiGenerated: true, status: 'nothing_heard', lines: [], transcript: '', provider: stt.name };
  }
  const partList = await catalogueCodes(deps);
  const known = new Set(partList.map((p) => p.code));
  // The speech cost is already spent: the model call is settled on top of it (see run()).
  const out = await run(
    'voice_card',
    'fast',
    () => deps.tools.structureVoice({ transcript, partCodes: partList }),
    budget,
    sttActual,
  );
  const lines = out.data.lines
    .slice(0, 20)
    .map((l) => ({
      partCode: l.part_code && known.has(l.part_code) ? l.part_code : null,
      action: l.action,
      qty: clampQty(l.qty),
      text: cleanLine(l.text),
    }))
    .filter((l) => l.text.length >= 2 || l.partCode !== null);
  const matched = lines.filter((l) => l.partCode !== null).length;
  await event('ok', lines.length, matched, out.usage);
  return { aiGenerated: true, status: 'ok', lines, transcript, provider: stt.name };
}
