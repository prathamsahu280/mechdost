import {
  isStaffRoleKey,
  MyAccessDto,
  type MyAccess,
  type StaffRoleKey,
} from '@mechdost/shared/staff-account';
import { authed, type ApiResult } from './orders-api';

/**
 * Admin → My account → "Your access" (founder 2026-12-08): the signed-in staff member's own roles, cities and staff
 * sign-ins from `GET /v1/me/access` (validated with the shared schema), and the pure view the card renders. Loaded
 * only by the real-sign-in admin screen.
 */
export function fetchMyAccess(locale: string): Promise<ApiResult<MyAccess>> {
  return authed(locale, '/me/access', MyAccessDto);
}

export interface AccessRowView {
  /** Stable key for the list. */
  key: string;
  /** `null`: a staff role this build has no name for (newer API): the card says "Other staff role". */
  role: StaffRoleKey | null;
  /** The city in the page language; `null` = all cities. */
  city: string | null;
  /** The date the role was given, in IST, in the page language. */
  since: string;
}

const dateFmt = (locale: string) =>
  new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const timeFmt = (locale: string) =>
  new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
  });

/** One row per staff grant, in the API's order (oldest first). */
export function accessRows(access: MyAccess, locale: string): AccessRowView[] {
  const date = dateFmt(locale);
  return access.grants.map((g, i) => ({
    key: `${g.role}-${g.city?.code ?? 'all'}-${String(i)}`,
    role: isStaffRoleKey(g.role) ? g.role : null,
    city: g.city ? (locale === 'hi' && g.city.nameHi ? g.city.nameHi : g.city.name) : null,
    since: date.format(new Date(g.grantedAt)),
  }));
}

/** A staff sign-in time as date and time in IST, or `null` when none was recorded. */
export function signInParts(iso: string | null, locale: string): { date: string; time: string } | null {
  if (!iso) return null;
  const at = new Date(iso);
  return { date: dateFmt(locale).format(at), time: timeFmt(locale).format(at) };
}

/** The analytics payload of `admin_my_account_viewed` (counts and flags only). */
export function accessViewedProps(access: MyAccess): {
  roles: number;
  cityScoped: boolean;
  hasPrevious: boolean;
} {
  return {
    roles: Math.min(access.grants.length, 20),
    cityScoped: access.grants.length > 0 && access.grants.every((g) => g.city !== null),
    hasPrevious: access.previousSignInAt !== null,
  };
}
