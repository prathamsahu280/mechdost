import type { USTAAD_TRACKS } from './codes';

/**
 * Who may answer network questions (spec 23 § Q&A): an Ustaad always; an apprentice only while the admin setting
 * `ustaad.qa.apprentice_can_answer` is on. One rule for the API gate, the repo and `/ustaad/me` (`canAnswer`).
 *
 * Kept in a schema-free module on purpose (bug 2026-11-29): the db repo imports it at runtime, and importing it from
 * the DTO file created the zod schemas before `@hono/zod-openapi` extended zod, so every API test failed to load with
 * "JoinDto.openapi is not a function". Never import DTO modules from packages/db at runtime.
 */
export function canAnswerQuestions(
  track: (typeof USTAAD_TRACKS)[number],
  apprenticeCanAnswer: boolean,
): boolean {
  return track === 'ustaad' || apprenticeCanAnswer;
}
