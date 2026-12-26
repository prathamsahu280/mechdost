/**
 * The network's API calls for a staff reader (founder 2026-12-03, Q-U-STAFF1). Once `GET /ustaad/me` said this
 * viewer reads only (`staff-reader-state.ts`), every member call that is not on the shared read allowlist is answered
 * with the API's own refusal without being sent. The API refuses it anyway (403 `USTAAD_STAFF_READ_ONLY`): this saves
 * a request and keeps the screens quiet.
 */
import { isUstaadStaffReadCall, USTAAD_STAFF_READ_ONLY } from '@mechdost/shared/ustaad/staff-read';
import {
  authed as baseAuthed,
  authedBytes as baseAuthedBytes,
  type ApiResult,
  type Schema,
} from '../orders-api';
import { USTAAD_JOIN_NEEDED } from '@mechdost/shared/ustaad/visitor';
import { isUstaadStaffReaderNow } from './staff-reader-state';
import { opensJoinSheet, requestJoin } from './visitor-state';

export { setUstaadStaffReader } from './staff-reader-state';

/** The refusal for a call a staff reader may not make, or null when it may go out. */
export function staffReaderRefusal(method: string, path: string): { status: 403; code: string } | null {
  // `GET /ustaad/me` is how the viewer is recognised as a reader at all: every screen's gate asks it, and a local refusal
  // here once flipped the reader back to the member menu on the second ask (founder 2026-12-15).
  if (method.toUpperCase() === 'GET' && path.split('?')[0] === '/ustaad/me') return null;
  if (!isUstaadStaffReaderNow() || !path.startsWith('/ustaad/') || isUstaadStaffReadCall(method, path))
    return null;
  return { status: 403, code: USTAAD_STAFF_READ_ONLY };
}

/** `authed` for the network's clients: refuses a staff reader's member calls before they go out. */
export async function authed<T>(
  locale: string,
  path: string,
  schema: Schema<T>,
  init?: Parameters<typeof baseAuthed>[3],
): Promise<ApiResult<T>> {
  const refused = staffReaderRefusal(init?.method ?? 'GET', path);
  if (refused) return { ok: false, ...refused };
  const res = await baseAuthed(locale, path, schema, init);
  // § 4a-quinquies: a visitor's tap opens the one-screen join; once joined the same call goes out again.
  if (res.ok || res.code !== USTAAD_JOIN_NEEDED || !opensJoinSheet(init?.method ?? 'GET', path)) return res;
  return (await requestJoin('sheet_action')) ? baseAuthed(locale, path, schema, init) : res;
}

export async function authedBytes(
  locale: string,
  path: string,
  maxBytes: number,
): Promise<ApiResult<Uint8Array>> {
  const refused = staffReaderRefusal('GET', path);
  if (refused) return { ok: false, ...refused };
  return baseAuthedBytes(locale, path, maxBytes);
}
