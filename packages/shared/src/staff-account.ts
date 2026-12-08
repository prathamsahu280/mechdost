import { z } from 'zod';

/**
 * Admin → My account → "Your access" (founder 2026-12-08; spec 08 "My account"). The signed-in staff member's own
 * staff roles, each with its city (`null` = all cities) and when it was given, and the latest two completed staff
 * sign-ins (password + phone code). Read-only: roles are given and taken in Admin → Staff by someone else.
 *
 * The staff roles the console can name (`adminPeople.role_<key>`), in the order of `ROLES`. A unit test holds this equal
 * to the staff roles of `rbac.ts`, so the browser does not load the whole role table to label a chip.
 */
export const STAFF_ROLE_KEYS = [
  'super_admin',
  'ops_manager',
  'city_manager',
  'support_agent',
  'finance',
  'catalogue_manager',
  'marketing',
  'community_manager',
] as const;
export type StaffRoleKey = (typeof STAFF_ROLE_KEYS)[number];
export const isStaffRoleKey = (v: string): v is StaffRoleKey =>
  (STAFF_ROLE_KEYS as readonly string[]).includes(v);

export const MyAccessCityDto = z
  .object({
    code: z.string(),
    name: z.string(),
    nameHi: z.string().nullable(),
  })
  .strict();

export const MyAccessGrantDto = z
  .object({
    /** A staff role key (`ROLES[key].staff`); the console shows `adminPeople.role_<key>`. */
    role: z.string(),
    city: MyAccessCityDto.nullable(),
    grantedAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export const MyAccessDto = z
  .object({
    grants: z.array(MyAccessGrantDto),
    /** The latest completed staff sign-in (normally this one); `null` when none was recorded. */
    lastSignInAt: z.iso.datetime({ offset: true }).nullable(),
    /** The one before it: lets the person spot a sign-in that was not theirs. */
    previousSignInAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .strict();

export type MyAccessCity = z.infer<typeof MyAccessCityDto>;
export type MyAccessGrant = z.infer<typeof MyAccessGrantDto>;
export type MyAccess = z.infer<typeof MyAccessDto>;
