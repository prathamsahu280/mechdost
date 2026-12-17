import { MemberViewDto, type Join, type MemberView } from '@mechdost/shared/ustaad/dto/members';
import type { ApiResult } from '../orders-api';
import { forgetMechanicCard } from '../mechanic-counter';
import { authed } from './staff-reader';

/**
 * `POST /v1/ustaad/join` from the browser (spec 23 § 8 "Membership"). Signed in with a verified phone; the answer is
 * validated with the shared schema (hard rule 4). Loaded with `import()` so pages that never join do not carry it.
 */
export async function submitUstaadJoin(locale: string, body: Join): Promise<ApiResult<MemberView>> {
  const res = await authed(locale, '/ustaad/join', MemberViewDto, { method: 'POST', body });
  // A card cached as "not a member" must not outlive the join: the next read asks again.
  if (res.ok) forgetMechanicCard();
  return res;
}
