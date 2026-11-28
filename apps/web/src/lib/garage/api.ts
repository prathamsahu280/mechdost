import { authed, type ApiResult, type Schema } from '../orders-api';
import type { GarageDto, PaperInput, ReminderPrefsDto, ServiceLogInput } from './types';

/**
 * My Garage on the API (`/v1/me/garage*`, design 2026-11-29, real data mode). The answer is checked for its shape
 * before the screens use it; the lead swaps this check for the shared Zod schema at merge. Loaded only by the real-mode
 * garage screens (dynamic import), never by demo pages.
 */
const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

const garageSchema: Schema<GarageDto> = {
  safeParse(value) {
    if (!isObject(value) || !Array.isArray(value.vehicles)) return { success: false };
    const ok = value.vehicles.every(
      (v) =>
        isObject(v) &&
        typeof v.id === 'string' &&
        isObject(v.score) &&
        Array.isArray(v.parts) &&
        Array.isArray(v.papers) &&
        Array.isArray(v.services) &&
        Array.isArray(v.reminders) &&
        isObject(v.cost) &&
        isObject(v.reminderPrefs),
    );
    return ok ? { success: true, data: value as unknown as GarageDto } : { success: false };
  },
};

/** For writes the screen reloads the garage afterwards, so the answer body is not read. */
const anyBody: Schema<unknown> = { safeParse: (value) => ({ success: true, data: value }) };

const loc = (locale: string) => (locale === 'hi' ? 'hi' : 'en');

export function fetchGarage(locale: string): Promise<ApiResult<GarageDto>> {
  return authed(locale, `/me/garage?locale=${loc(locale)}`, garageSchema);
}

export function postOdometer(locale: string, vehicleId: string, km: number) {
  return authed(locale, `/me/garage/vehicles/${vehicleId}/odometer`, anyBody, {
    method: 'POST',
    body: { km },
  });
}

export function putPaper(locale: string, vehicleId: string, input: Omit<PaperInput, 'photo'>) {
  return authed(locale, `/me/garage/vehicles/${vehicleId}/papers/${input.kind}`, anyBody, {
    method: 'PUT',
    body: input,
  });
}

/** Photo of a paper: multipart, stored privately by the API (WebP, EXIF stripped). */
export async function uploadPaperPhoto(
  locale: string,
  vehicleId: string,
  kind: string,
  photo: File,
): Promise<boolean> {
  const { currentIdToken } = await import('../auth/firebase-client');
  const token = await currentIdToken(locale).catch(() => null);
  if (!token || !API) return false;
  const form = new FormData();
  form.append('file', photo);
  try {
    const res = await fetch(`${API}/v1/me/garage/vehicles/${vehicleId}/papers/${kind}/photo`, {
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

/** A short-lived signed link to the stored copy of a paper. */
export async function paperCopyUrl(locale: string, vehicleId: string, kind: string): Promise<string | null> {
  const urlSchema: Schema<{ url: string }> = {
    safeParse: (v) =>
      isObject(v) && typeof v.url === 'string' && v.url.startsWith('https://')
        ? { success: true, data: { url: v.url } }
        : { success: false },
  };
  const res = await authed(locale, `/me/garage/vehicles/${vehicleId}/papers/${kind}/copy`, urlSchema);
  return res.ok ? res.data.url : null;
}

export function postServiceLog(locale: string, vehicleId: string, input: ServiceLogInput) {
  return authed(locale, `/me/garage/vehicles/${vehicleId}/service-logs`, anyBody, {
    method: 'POST',
    body: input,
  });
}

export function patchReminder(locale: string, reminderId: string, action: 'done' | 'snooze') {
  return authed(locale, `/me/garage/reminders/${reminderId}`, anyBody, { method: 'PATCH', body: { action } });
}

export function putReminderPrefs(locale: string, vehicleId: string, prefs: ReminderPrefsDto) {
  return authed(locale, `/me/garage/vehicles/${vehicleId}/reminder-prefs`, anyBody, {
    method: 'PUT',
    body: prefs,
  });
}

export function postPartFlag(
  locale: string,
  vehicleId: string,
  partCode: string,
  reason: string,
  note: string,
) {
  return authed(locale, `/me/garage/vehicles/${vehicleId}/parts/${partCode}/flag`, anyBody, {
    method: 'POST',
    body: { reason, note },
  });
}
