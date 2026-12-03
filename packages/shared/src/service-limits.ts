/**
 * Limits the browser checks before the API does (no Zod here, so client code imports it without the schema library;
 * audit batch B 2026-12-02: one constant instead of copies in the web).
 * The odometer: whole km up to this, everywhere — a workshop's job reading, My Garage readings and the saved vehicle
 * (founder 2026-12-03, Q-ADM-B3: "one odometer limit everywhere: 999,999 km"). `account.ts`, `service-requests.ts`
 * and `garage/codes.ts` re-export it.
 */
export const ODOMETER_MAX_KM = 999_999;
