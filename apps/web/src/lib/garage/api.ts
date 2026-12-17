import {
  GarageFullDto as GarageFullAnswer,
  GarageAiConsentDto as AiConsentAnswer,
  ReminderPrefsDto as PrefsAnswer,
  type ReminderChannel,
  type ReminderPrefsInput,
} from '@mechdost/shared/garage';
import { authed, type ApiResult, type Schema } from '../orders-api';
import { onAccountChange } from '../auth/account-switch';
import { EARLY_LEAD_DAYS, vehicleFromApi } from './from-api';
import type { GarageDto, PaperInput, ReminderPrefsDto, ServiceLogInput } from './types';

/**
 * My Garage on the API (`/v1/me/garage*`, design 2026-11-29, real data mode). Every answer is checked with the shared
 * Zod schema before the screens use it. Loaded only by the real-mode garage screens, never by demo pages.
 */
const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');

/** For writes the screen reloads the garage afterwards, so the answer body is not read. */
const anyBody: Schema<unknown> = { safeParse: (value) => ({ success: true, data: value }) };

/** Small answers (the web app has no direct Zod dependency; the big ones use the shared schemas above). */
function field<K extends string>(key: K): Schema<Record<K, string>> {
  return {
    safeParse(value) {
      const v: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
      return typeof v === 'string'
        ? { success: true, data: { [key]: v } as Record<K, string> }
        : { success: false };
    },
  };
}
const written = field('id');
const photoLinks = field('largeUrl');

const base = (vehicleId: string) => `/me/garage/${vehicleId}`;

/**
 * Every vehicle's garage in ONE call (`/me/garage/full`, 2026-11-29) plus the reminder choices and the AI consent, as
 * the screens' view model. It used to be the list and then one call per vehicle, which on a slow server stacked up.
 */
export async function fetchGarage(locale: string): Promise<ApiResult<GarageDto>> {
  const [full, prefs, consent] = await Promise.all([
    authed(locale, '/me/garage/full', GarageFullAnswer),
    authed(locale, '/me/garage/reminder-prefs', PrefsAnswer),
    authed(locale, '/me/garage/ai-consent', AiConsentAnswer),
  ]);
  if (!full.ok) return full;
  if (!prefs.ok) return prefs;
  if (!consent.ok) return consent;
  const now = new Date();
  const vehicles: GarageDto['vehicles'] = full.data.vehicles.map((g) =>
    vehicleFromApi(g, prefs.data, locale, now),
  );
  return {
    ok: true,
    data: {
      vehicles,
      aiEnabled: false,
      aiConsent: consent.data.granted,
      vehiclePhotos: full.data.vehiclePhotos,
      bayLightCord: full.data.bayLightCord,
      ownPhotos: full.data.ownPhotos,
    },
  };
}

/** How long an early garage request may stand in for the first load (I7, 2026-11-29). */
const PRIMED_MS = 10_000;
let primed: { locale: string; at: number; pending: Promise<ApiResult<GarageDto>> } | null = null;

// Another person: the early request of the previous one is dropped (the first read of a page load keeps it).
onAccountChange(() => {
  primed = null;
});

/**
 * Start the garage request before React mounts (simulation I7: it started 620-720 ms after navigation, after
 * hydration and the first effect). The page's first load takes it with {@link takePrimedGarage}.
 */
export function primeGarage(locale: string, now = Date.now()): void {
  if (primed?.locale === locale && now - primed.at < PRIMED_MS) return;
  primed = { locale, at: now, pending: fetchGarage(locale) };
}

/** The early request when it is fresh and for this locale (once only); otherwise null and the caller fetches. */
export function takePrimedGarage(locale: string, now = Date.now()): Promise<ApiResult<GarageDto>> | null {
  const p = primed;
  primed = null;
  return p?.locale === locale && now - p.at < PRIMED_MS ? p.pending : null;
}

export function postOdometer(locale: string, vehicleId: string, km: number) {
  return authed(locale, `${base(vehicleId)}/odometer`, anyBody, { method: 'POST', body: { km } });
}

/** "₹4,85,000" or "485000" typed by the owner -> paise; null when blank or not a number. */
export function paiseFromText(text: string): number | null {
  const digits = text.replace(/[^\d.]/g, '');
  if (digits === '') return null;
  const n = Math.round(Number(digits) * 100);
  return Number.isFinite(n) ? n : null;
}

/** Add a paper (no id yet) or edit the one the owner has (id and version). Answers the paper id on success. */
export async function savePaper(
  locale: string,
  vehicleId: string,
  input: Omit<PaperInput, 'photo'>,
): Promise<{ ok: true; id: string } | { ok: false }> {
  const fact = (code: string) => input.facts.find((f) => f.code === code)?.value ?? '';
  const insuredValuePaise = paiseFromText(fact('insured_value'));
  const ncb = paiseFromText(fact('ncb_pct'));
  const ncbPercent = ncb === null ? null : Math.min(100, Math.round(ncb / 100));
  const premiumPaise = paiseFromText(fact('premium'));
  const issuer = input.issuer === '' ? null : input.issuer;
  const last4 = input.last4 === '' ? null : input.last4;
  if (input.id !== null && input.version !== null) {
    const res = await authed(locale, `${base(vehicleId)}/papers/${input.id}`, anyBody, {
      method: 'PATCH',
      body: {
        version: input.version,
        validUntil: input.validUntil,
        issuer,
        last4,
        insuredValuePaise,
        ncbPercent,
        premiumPaise,
      },
    });
    return res.ok ? { ok: true, id: input.id } : { ok: false };
  }
  const res = await authed(locale, `${base(vehicleId)}/papers`, written, {
    method: 'POST',
    body: {
      kind: input.kind,
      validUntil: input.validUntil,
      issuer,
      last4,
      insuredValuePaise,
      ncbPercent,
      premiumPaise,
    },
  });
  return res.ok ? { ok: true, id: res.data.id } : { ok: false };
}

/** Photo of a paper: multipart, stored privately by the API (WebP, EXIF stripped). */
export async function uploadPaperPhoto(
  locale: string,
  vehicleId: string,
  paperId: string,
  photo: File,
): Promise<boolean> {
  const { currentIdToken } = await import('../auth/firebase-client');
  const token = await currentIdToken(locale).catch(() => null);
  if (!token || !API) return false;
  const form = new FormData();
  form.append('file', photo);
  try {
    const res = await fetch(`${API}/v1${base(vehicleId)}/papers/${paperId}/photo`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** A short-lived signed link (10 minutes) to the stored copy of a paper. */
export async function paperCopyUrl(
  locale: string,
  vehicleId: string,
  paperId: string,
): Promise<string | null> {
  const res = await authed(locale, `${base(vehicleId)}/papers/${paperId}/photo`, photoLinks);
  if (!res.ok) return null;
  return `${API}${res.data.largeUrl}`;
}

/** The JSON a logged service is sent as (the server's `ServiceLogInput`). */
export function serviceLogBody(input: ServiceLogInput) {
  return {
    date: input.date,
    km: input.km,
    title: (input.note || input.items.join(', ') || input.workshopName).slice(0, 120),
    items: input.items.map((name) => ({ name: name.slice(0, 80), qty: null })),
    partsDone: input.partsDone,
    labourPaise: input.labourPaise,
    partsPaise: input.partsPaise,
    workshopName: input.workshopName === '' ? null : input.workshopName,
  };
}

export function postServiceLog(locale: string, vehicleId: string, input: ServiceLogInput) {
  return authed(locale, `${base(vehicleId)}/service-logs`, anyBody, {
    method: 'POST',
    body: serviceLogBody(input),
  });
}

/** Remove an entry the owner logged (never a MechDost job); `version` is the one the entry was read with. */
export function deleteServiceLog(locale: string, vehicleId: string, entryId: string, version: number) {
  const logId = entryId.startsWith('log:') ? entryId.slice(4) : entryId;
  return authed(locale, `${base(vehicleId)}/service-logs/${logId}?version=${String(version)}`, anyBody, {
    method: 'DELETE',
  });
}

/** Give or withdraw the separate AI consent (append-only on the server). */
export function putAiConsent(locale: string, granted: boolean) {
  return authed(locale, '/me/garage/ai-consent', AiConsentAnswer, { method: 'PUT', body: { granted } });
}

export function postReminderAction(
  locale: string,
  vehicleId: string,
  key: string,
  action: 'done' | 'snooze',
  snoozeDays: number,
) {
  return authed(locale, `${base(vehicleId)}/reminders/${key}/${action}`, anyBody, {
    method: 'POST',
    ...(action === 'snooze' ? { body: { days: snoozeDays } } : {}),
  });
}

/**
 * Save the channels and lead days. WhatsApp and SMS are opt-in on the server and not on this screen yet, so the
 * saved ones are read first and kept: switching the three on-screen channels never turns those off.
 */
export async function saveReminderPrefs(locale: string, prefs: ReminderPrefsDto) {
  const current = await authed(locale, '/me/garage/reminder-prefs', PrefsAnswer);
  if (!current.ok) return current;
  const channels = new Set<ReminderChannel>(
    current.data.channels.filter((c) => c === 'whatsapp' || c === 'sms'),
  );
  if (prefs.inApp) channels.add('in_app');
  if (prefs.push) channels.add('push');
  if (prefs.email) channels.add('email');
  const body: ReminderPrefsInput = {
    channels: [...channels],
    leadDaysOverride: prefs.leadDays === 'early' ? [...EARLY_LEAD_DAYS] : null,
  };
  return authed(locale, '/me/garage/reminder-prefs', anyBody, { method: 'PUT', body });
}

export function postFlag(locale: string, vehicleId: string, checkId: string, reason: string, note: string) {
  return authed(locale, `${base(vehicleId)}/flags`, anyBody, {
    method: 'POST',
    body: { target: 'part_check', targetId: checkId, reason, note },
  });
}
