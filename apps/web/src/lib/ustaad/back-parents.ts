/**
 * Where "Back to …" goes (founder 2026-12-01). One table, so the label key (`ustaad.back.<parent>`) and the address
 * never drift, and the source guard (`back-links.test.ts`) can list the pages that must have the link.
 */
export const BACK_PARENTS = {
  me: '/ustaad/me',
  home: '/ustaad',
  ask: '/ustaad/ask',
  jobs: '/ustaad/jobs',
} as const;

export type BackParent = keyof typeof BACK_PARENTS;
