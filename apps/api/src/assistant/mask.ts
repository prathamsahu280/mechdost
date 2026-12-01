import { maskContactsInText } from '@mechdost/shared/ustaad/moderation';
import { maskPii } from '../ustaad/correction/mask';

/**
 * Masks a question or answer before it is stored in the learning log (founder 2026-12-01; research section h). Reuses
 * the Ustaad masks (e-mail, UPI, @handles, GSTIN, PAN, IFSC, Aadhaar, phone, long numbers, plates; phone-like runs and
 * e-mails again), then order/service/ticket codes, PIN codes, any 4+ digit run, and "my name is …" / "mera naam … hai"
 * / "मेरा नाम … है". The result keeps no identifier a person could be found by.
 */
const CODE = /\b(?:MD|SR|REQ|QT|PA|RSA)-[A-Z]{2,4}-\d{4}-[0-9A-Z]{4,8}\b/giu;
const PIN = /(?<!\p{Nd})[1-9]\p{Nd}{2}\s?\p{Nd}{3}(?!\p{Nd})/gu;
const DIGITS = /\p{Nd}{4,}/gu;
const NAME_EN = /\b(my name is|i am|i'm|this is)\s+[\p{L}.]+(?:\s+[\p{L}.]+)?/giu;
const NAME_HINGLISH = /\b(mera naam|mera name|naam)\s+[\p{L}.]+(?:\s+[\p{L}.]+)?/giu;
const NAME_HI = /(मेरा नाम|नाम)\s+[\p{L}\p{M}.]+(?:\s+[\p{L}\p{M}.]+)?/gu;
const ADDRESS =
  /\b(house|h\.?\s?no|flat|plot|gali|lane|ward|sector|makan)\s*(?:no\.?|number)?\s*[\p{L}\p{Nd}/-]+/giu;

/** Names a person gave about themselves ("my name is Ravi Sahu" → Ravi, Sahu), to mask them in the answer too. */
export function namesIn(text: string): string[] {
  const out: string[] = [];
  for (const re of [NAME_EN, NAME_HINGLISH, NAME_HI])
    for (const m of text.matchAll(re)) {
      if (!/name|naam|नाम/iu.test(m[1] ?? '')) continue;
      const words = m[0]
        .slice(m[1]?.length ?? 0)
        .trim()
        .split(/\s+/u);
      for (const w of words) if (w.length >= 3 && !['hai', 'है'].includes(w.toLowerCase())) out.push(w);
    }
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** `names`: extra words to remove wherever they appear (the caller's first name, names from the question). */
export function maskForLog(text: string, names: readonly (string | null | undefined)[] = []): string {
  let t = maskPii(text.slice(0, 600)).masked.replace(/⟦\d+⟧/gu, '[x]');
  for (const n of names)
    if (n && n.length >= 3)
      t = t.replace(new RegExp(`(?<![\\p{L}\\p{M}])${escape(n)}(?![\\p{L}\\p{M}])`, 'giu'), '[name]');
  t = maskContactsInText(t);
  t = t
    .replace(CODE, '[code]')
    .replace(NAME_EN, '$1 [name]')
    .replace(NAME_HINGLISH, '$1 [name]')
    .replace(NAME_HI, '$1 [name]')
    .replace(ADDRESS, '[address]')
    .replace(PIN, '[pin]')
    .replace(DIGITS, '#');
  return t.replace(/\s+/gu, ' ').trim();
}
