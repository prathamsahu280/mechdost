/** Typed domain errors; the API maps them to HTTP status codes. */

export class ConflictError extends Error {
  readonly status = 409;
  readonly code: string;
  /** Machine-readable specifics for the client (e.g. the caller's own order that is in the way). Never personal data. */
  readonly details?: unknown;
  constructor(message: string, code = 'CONFLICT', details?: unknown) {
    super(message);
    this.name = 'ConflictError';
    this.code = code;
    this.details = details;
  }
}

export class NotFoundError extends Error {
  readonly status = 404;
  readonly code = 'NOT_FOUND';
  constructor(message = 'Not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

/** The sign-in that asks was ended meanwhile (the API's memory of it is up to a minute old); the API answers 401. */
export class SessionEndedError extends Error {
  readonly status = 401;
  readonly code = 'SESSION_ENDED';
  constructor(message = 'This sign-in was ended — sign in again') {
    super(message);
    this.name = 'SessionEndedError';
  }
}

/** A per-member daily cap that is an admin setting was reached (Ustaad follows, threads, profiles); the API answers 429. */
export class DailyCapError extends Error {
  readonly status = 429;
  readonly code: string;
  constructor(message: string, code = 'DAILY_CAP') {
    super(message);
    this.name = 'DailyCapError';
    this.code = code;
  }
}

/** The actor may not do this at all (e.g. a blocked customer ordering); the API answers 403. */
export class ForbiddenError extends Error {
  readonly status = 403;
  readonly code: string;
  constructor(message: string, code = 'FORBIDDEN') {
    super(message);
    this.name = 'ForbiddenError';
    this.code = code;
  }
}

export class ValidationError extends Error {
  readonly status = 422;
  readonly code: string;
  /** Machine-readable specifics for the client (e.g. which cart lines changed). Never personal data. */
  readonly details?: unknown;
  constructor(message: string, code = 'VALIDATION', details?: unknown) {
    super(message);
    this.name = 'ValidationError';
    this.code = code;
    this.details = details;
  }
}

/** Postgres SQLSTATE of an error thrown by any driver (postgres-js, PGlite, wrapped by Drizzle). */
export function pgCode(err: unknown): string | undefined {
  let e: unknown = err;
  for (let i = 0; i < 4 && e && typeof e === 'object'; i++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
    e = (e as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Map integrity violations to domain errors; rethrow anything else untouched. */
export function mapPgError(err: unknown): never {
  switch (pgCode(err)) {
    case '23505':
      throw new ConflictError('A conflicting record already exists', 'UNIQUE_VIOLATION');
    case '23P01':
      throw new ConflictError('That slot or resource is already taken', 'EXCLUSION_VIOLATION');
    case '23514':
      throw new ValidationError('A data rule was violated', 'CHECK_VIOLATION');
    case '23503':
      throw new ValidationError('A referenced record does not exist', 'FOREIGN_KEY_VIOLATION');
    case '40001':
      throw new ConflictError('Concurrent update, please retry', 'SERIALIZATION_FAILURE');
    case undefined:
    default:
      throw err;
  }
}
