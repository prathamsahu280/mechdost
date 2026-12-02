/**
 * Limits of a service job that the browser checks before the API does (no Zod here, so client code imports it
 * without the schema library; audit batch B 2026-12-02: one constant instead of a copy in the web).
 * The odometer a workshop records on a job: whole km up to this. (My Garage's own vehicle readings use
 * `ODOMETER_MAX_KM` in `account.ts`, 999,999 km; the two are separate on purpose until a ruling, see decisions.)
 */
export const SERVICE_ODOMETER_MAX_KM = 2_000_000;
