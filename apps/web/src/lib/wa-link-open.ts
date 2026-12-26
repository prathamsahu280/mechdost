import { WA_LINK_CODE, WA_LINK_CODE_PARAM, WA_LINK_OPEN_PATH } from '@mechdost/shared/wa-follow-up';
import { consentChoice, onConsentChange } from './consent';

/**
 * The first open of a link from one of our WhatsApp messages (spec 12, spec 18 "Follow-ups"). Only loaded when the address
 * carries the code. Sent after "Allow analytics" (at once for somebody who allowed it before), held in memory while the
 * visitor has not answered, dropped on "Essential only". No visitor id goes with it.
 */
let held: { code: string; path: string } | null = null;
let listening = false;

function flush(): void {
  const choice = consentChoice();
  const api = process.env.NEXT_PUBLIC_API_URL;
  if (!held || !choice) return;
  const open = held;
  held = null;
  if (!choice.analytics || !api) return;
  void fetch(`${api}${WA_LINK_OPEN_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(open),
    credentials: 'omit',
    keepalive: true,
  }).catch(() => undefined);
}

export function reportLinkOpen(search: string, path: string): void {
  const code = new URLSearchParams(search).get(WA_LINK_CODE_PARAM);
  if (!code || !WA_LINK_CODE.test(code)) return;
  held = { code, path };
  if (!listening) {
    listening = true;
    onConsentChange(flush);
  }
  flush();
}
