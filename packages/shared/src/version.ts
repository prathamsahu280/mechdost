import { z } from 'zod';

/** Largest value of a Postgres `integer` column (every `version` column). */
export const INT4_MAX = 2_147_483_647;

/**
 * A row `version` sent by a client (optimistic concurrency). Capped at the column's range: without the cap,
 * `version: 99999999999` reached the database as error 22003 and answered 500 (audit 2026-12-09, M1).
 */
export const VersionInt = z.number().int().min(1).max(INT4_MAX);
