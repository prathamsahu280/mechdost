/**
 * The longest a console page waits for that answer. `fetch` has no time limit and the sign-in service gives up only
 * after 30 to 60 seconds, so a request that hung kept staff on an empty skeleton (review 2026-12-22). After it the
 * console opens as it does when the request fails (the API checks every call and each panel shows its own error), and a
 * later answer still counts.
 * On its own: importing it from `staff-session.ts` tied the console's permissions to the session code, and the bundler then
 * cut a script of every public page in two (+0.9 KB gz, 2026-12-22).
 */
export const STAFF_ANSWER_LIMIT_MS = 8000;
