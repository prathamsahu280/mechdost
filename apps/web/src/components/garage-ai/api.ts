import {
  GarageAiAnswer,
  GarageAiPaperSuggestion,
  GarageAiSummary,
  type GarageAiAnswerDto,
  type GarageAiPaperSuggestionDto,
  type GarageAiSummaryDto,
} from '@mechdost/shared/garage-ai';
import {
  GarageAiMessageDraft,
  GarageAiPhotoCheck,
  GarageAiQuoteCheck,
  GarageAiUpsellResult,
  GarageAiVoiceCard,
  type GarageAiMessageDraftDto,
  type GarageAiPhotoCheckDto,
  type GarageAiQuoteCheckDto,
  type GarageAiUpsellResultDto,
  type GarageAiVoiceCardDto,
} from '@mechdost/shared/garage-ai-tools';
import { authed, type ApiResult, type Schema } from '@/lib/orders-api';

/**
 * My Garage AI over HTTP (customer and workshop). Every answer is checked against the shared Zod schema before a
 * screen reads it. Photos, audio and text are sent once and never kept in the browser beyond the open panel.
 */
const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
type Locale = 'en' | 'hi';

const json = <T>(schema: Schema<T>) => schema;

/** Multipart POST with the same sign-in as `authed` (one token refresh is not needed: these calls are user-driven). */
async function postForm<T>(
  locale: string,
  path: string,
  form: FormData,
  schema: Schema<T>,
): Promise<ApiResult<T>> {
  const { currentIdToken } = await import('@/lib/auth/firebase-client');
  const token = await currentIdToken(locale).catch(() => null);
  if (!token) return { ok: false, status: 401, code: 'AUTH_REQUIRED' };
  if (!API) return { ok: false, status: 0, code: 'UNAVAILABLE' };
  let res: Response;
  try {
    res = await fetch(`${API}/v1${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
      cache: 'no-store',
      signal: AbortSignal.timeout(40_000),
    });
  } catch {
    return { ok: false, status: 0, code: 'NETWORK' };
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code =
      typeof body === 'object' && body !== null && 'error' in body
        ? (body as { error?: { code?: unknown } }).error?.code
        : undefined;
    return {
      ok: false,
      status: res.status,
      code: typeof code === 'string' ? code : `HTTP_${String(res.status)}`,
    };
  }
  const parsed = schema.safeParse(body);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, status: res.status, code: 'BAD_RESPONSE' };
}

const vehicle = (id: string) => `/me/garage/${id}`;
const job = (code: string) => `/workshop/requests/${code}`;

export const garageAiApi = {
  summary: (locale: Locale, vehicleId: string): Promise<ApiResult<GarageAiSummaryDto>> =>
    authed(locale, `${vehicle(vehicleId)}/summary?locale=${locale}`, json(GarageAiSummary)),
  ask: (locale: Locale, vehicleId: string, question: string): Promise<ApiResult<GarageAiAnswerDto>> =>
    authed(locale, `${vehicle(vehicleId)}/ask`, json(GarageAiAnswer), {
      method: 'POST',
      body: { question, locale },
    }),
  readPaper(locale: Locale, vehicleId: string, file: File): Promise<ApiResult<GarageAiPaperSuggestionDto>> {
    const form = new FormData();
    form.append('file', file);
    return postForm(locale, `${vehicle(vehicleId)}/papers/read`, form, json(GarageAiPaperSuggestion));
  },
  quoteText: (locale: Locale, vehicleId: string, text: string): Promise<ApiResult<GarageAiQuoteCheckDto>> =>
    authed(locale, `${vehicle(vehicleId)}/quote-check`, json(GarageAiQuoteCheck), {
      method: 'POST',
      body: { text, locale },
    }),
  quoteFile(locale: Locale, vehicleId: string, file: File): Promise<ApiResult<GarageAiQuoteCheckDto>> {
    const form = new FormData();
    form.append('file', file);
    return postForm(locale, `${vehicle(vehicleId)}/quote-check`, form, json(GarageAiQuoteCheck));
  },
  photo(
    locale: Locale,
    vehicleId: string,
    family: string,
    file: File,
  ): Promise<ApiResult<GarageAiPhotoCheckDto>> {
    const form = new FormData();
    form.append('family', family);
    form.append('file', file);
    return postForm(locale, `${vehicle(vehicleId)}/photo-check`, form, json(GarageAiPhotoCheck));
  },
};

export const workshopAiApi = {
  upsell: (locale: Locale, code: string): Promise<ApiResult<GarageAiUpsellResultDto>> =>
    authed(locale, `${job(code)}/upsell-check`, json(GarageAiUpsellResult), {
      method: 'POST',
      body: { locale },
    }),
  draft: (
    locale: Locale,
    code: string,
    channel: string,
    language: string,
  ): Promise<ApiResult<GarageAiMessageDraftDto>> =>
    authed(locale, `${job(code)}/message-draft`, json(GarageAiMessageDraft), {
      method: 'POST',
      body: { channel, language, locale },
    }),
  photo(locale: Locale, code: string, family: string, file: File): Promise<ApiResult<GarageAiPhotoCheckDto>> {
    const form = new FormData();
    form.append('family', family);
    form.append('file', file);
    return postForm(locale, `${job(code)}/photo-check`, form, json(GarageAiPhotoCheck));
  },
  voice(
    locale: Locale,
    code: string,
    audio: Blob,
    seconds: number,
  ): Promise<ApiResult<GarageAiVoiceCardDto>> {
    const form = new FormData();
    form.append('seconds', String(seconds));
    form.append('file', audio, 'note');
    return postForm(locale, `${job(code)}/voice-card`, form, json(GarageAiVoiceCard));
  },
};
