/**
 * City and State under an address form's PIN field (decision 2026-12-06 "Address in parts"). The answer comes from
 * `GET /v1/geo/pincode/{pin}` (loaded on demand, `pin-place-api.ts`); this file is the pure part the forms and the
 * unit test share: when to look up, and what to show for each outcome. The lookup never blocks saving or ordering:
 * the server that saves checks the PIN again.
 */

export interface PlaceAnswer {
  city: string | null;
  state: string;
  serviceable: boolean;
  /** What we promise this PIN (decision 2026-12-09 "Open Chhattisgarh"); absent from an older API or the demo. */
  delivery?: {
    promise: 'local' | 'courier' | 'unavailable';
    reason: 'outside_state' | 'unknown' | 'switched_off' | null;
    daysMin: number | null;
    daysMax: number | null;
  };
}

export type PinPlace =
  | { kind: 'idle' }
  | { kind: 'checking'; pincode: string }
  | { kind: 'known'; pincode: string; place: PlaceAnswer }
  | { kind: 'unknown'; pincode: string }
  /** Network, rate limit, or no API (demo, e2e): show nothing, the form still submits. */
  | { kind: 'failed'; pincode: string };

const PIN = /^[1-9][0-9]{5}$/;

/** A lookup is worth making only for six valid digits. */
export function pinToLookUp(value: string): string | null {
  const v = value.trim();
  return PIN.test(v) ? v : null;
}

/** The answer of the API call as a place state (404 = we do not know the PIN; everything else that failed = failed). */
export function placeFromResult(
  pincode: string,
  result: { ok: true; data: PlaceAnswer } | { ok: false; status: number; code: string },
): PinPlace {
  if (result.ok) return { kind: 'known', pincode, place: result.data };
  if (result.status === 404) return { kind: 'unknown', pincode };
  return { kind: 'failed', pincode };
}

/**
 * The browser demo has no API: its Raipur PINs (492xxx, 493xxx) are Raipur, Chhattisgarh; the names come from the
 * locale files (`addressForm.demoCity` / `demoState`), so this only says whether the PIN is the demo city's.
 */
export function isDemoCityPin(pincode: string): boolean {
  return PIN.test(pincode) && (pincode.startsWith('492') || pincode.startsWith('493'));
}

/**
 * Keep the answer only if it is for the PIN in the field now (a slow answer for an older PIN is dropped).
 */
export function acceptPlace(current: string, answer: PinPlace): boolean {
  return answer.kind !== 'idle' && pinToLookUp(current) === answer.pincode;
}

/** What the City and State boxes and the note under them show. */
export function placeView(state: PinPlace): {
  city: string;
  state: string;
  note: 'checking' | 'unknownPin' | 'notServed' | 'outsideState' | 'courier' | null;
  /** The courier window for the `courier` note. */
  days?: { min: number; max: number };
} {
  switch (state.kind) {
    case 'checking':
      return { city: '', state: '', note: 'checking' };
    case 'known': {
      const d = state.place.delivery;
      const base = { city: state.place.city ?? '', state: state.place.state };
      if (d?.promise === 'courier' && d.daysMin !== null && d.daysMax !== null)
        return { ...base, note: 'courier', days: { min: d.daysMin, max: d.daysMax } };
      if (d?.promise === 'unavailable' && d.reason === 'outside_state')
        return { ...base, note: 'outsideState' };
      return { ...base, note: state.place.serviceable ? null : 'notServed' };
    }
    case 'unknown':
      return { city: '', state: '', note: 'unknownPin' };
    case 'failed':
    case 'idle':
      return { city: '', state: '', note: null };
  }
}
