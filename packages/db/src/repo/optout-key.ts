import { blindIndex, type Keyring } from '../crypto';

/**
 * The keyed index of a WhatsApp number for the opt-out list (`whatsapp_optouts`). An unkeyed hash of an Indian mobile number
 * can be reversed by trying every number, so the number is indexed with the data keyring's HMAC (`blindIndex`, purpose
 * `whatsapp_optout`): the same value always maps to the same index, and the index means nothing without `DATA_INDEX_KEY`.
 *
 * The keyring is set once at start by the API and the worker (`configureNumberIndex`). Many repositories queue WhatsApp
 * rows, so it is held here instead of being threaded through every call. With no key set, `numberIndex` throws
 * `NumberIndexKeyMissing` and callers FAIL CLOSED: a message that is not a reply the person asked for is not queued, and an
 * opt-out of a number with no account cannot be recorded (the webhook then answers 5xx so Meta redelivers it).
 */
export const NUMBER_INDEX_PURPOSE = 'whatsapp_optout';

export class NumberIndexKeyMissing extends Error {
  readonly code = 'optout_key_missing';
  constructor() {
    super('optout_key_missing');
    this.name = 'NumberIndexKeyMissing';
  }
}

let ring: Keyring | null = null;
let onMissing: (code: string) => void = () => undefined;
let lastReported = 0;

/** Sets (or, with null, clears) the keyring and where the "key missing" code is reported (a code only, never a number). */
export function configureNumberIndex(keyring: Keyring | null, report?: (code: string) => void): void {
  ring = keyring;
  if (report) onMissing = report;
}

/** The keyed index of an E.164 number (with or without `+`); throws when no keyring is set. Another purpose gives another index. */
export function numberIndex(phone: string, purpose: string = NUMBER_INDEX_PURPOSE): string {
  if (!ring) {
    // One report a minute: a missing key shows on every queued message, which would flood the log.
    const now = Date.now();
    if (now - lastReported > 60_000) {
      lastReported = now;
      onMissing('optout_key_missing');
    }
    throw new NumberIndexKeyMissing();
  }
  return blindIndex(phone.replace(/^\+/u, ''), ring, purpose);
}

const lastByCode = new Map<string, number>();

/**
 * Reports a code (never a number) through the same hook as the missing key: an error log in the API and the worker and, for the
 * codes the alert knows, an ops alert. Each code is reported at most once a minute, so a failing step cannot flood the log.
 */
export function reportOptOutCode(code: string, gapMs = 60_000): void {
  const now = Date.now();
  if (now - (lastByCode.get(code) ?? 0) < gapMs) return;
  lastByCode.set(code, now);
  onMissing(code);
}

/** Tests only: forget when each code was last reported. */
export function resetOptOutReportThrottle(): void {
  lastByCode.clear();
  lastReported = 0;
}
