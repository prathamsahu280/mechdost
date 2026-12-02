/**
 * View helpers for Admin → Site content in real sign-in builds (spec 08 "Content"; Stream D 2026-11-14). The API
 * keeps a draft and a live text per key and language (`GET /v1/admin/content`). A publisher's save writes the draft
 * and publishes it (or publishes a waiting draft); emptying a field unpublishes it (the default text shows again). A
 * city manager only saves drafts for their city (audit batch B 2026-12-02).
 */
export interface ContentEntry {
  key: string;
  locale: 'en' | 'hi';
  draft: { value: unknown; version: number } | null;
  published: { value: unknown; version: number } | null;
}

export interface ContentField {
  /** Text in the box: a waiting draft when there is one (what someone is about to publish), else the live text. */
  text: string;
  /** The live text ('' = the default shows). */
  liveText: string;
  /** A draft is waiting to be published (publishing removes the draft row). */
  waiting: boolean;
  draftVersion: number | null;
  publishedVersion: number | null;
}

const asText = (value: unknown) => (typeof value === 'string' ? value : '');

export function contentField(
  entries: readonly ContentEntry[],
  key: string,
  locale: 'en' | 'hi',
): ContentField {
  const entry = entries.find((e) => e.key === key && e.locale === locale);
  const liveText = entry?.published ? asText(entry.published.value) : '';
  return {
    text: entry?.draft ? asText(entry.draft.value) : liveText,
    liveText,
    waiting: Boolean(entry?.draft),
    draftVersion: entry?.draft?.version ?? null,
    publishedVersion: entry?.published?.version ?? null,
  };
}

export type ContentStep =
  | { kind: 'none' }
  | { kind: 'draft'; text: string; draftVersion: number | null }
  | { kind: 'publish'; text: string; draftVersion: number | null }
  | { kind: 'publishDraft'; draftVersion: number }
  | { kind: 'unpublish'; version: number };

/**
 * What saving one field needs. A publisher (`content:publish`): draft + publish a change, publish a waiting draft as
 * it stands, unpublish an emptied field. Anyone else (a city manager, spec 08 "a city manager drafts, someone else
 * publishes"): save a changed text as a draft, nothing else.
 */
export function contentStep(field: ContentField, typed: string, canPublish: boolean): ContentStep {
  const text = typed.trim();
  if (text === field.text.trim())
    return canPublish && field.waiting && field.draftVersion !== null
      ? { kind: 'publishDraft', draftVersion: field.draftVersion }
      : { kind: 'none' };
  if (text === '')
    return canPublish && field.publishedVersion !== null
      ? { kind: 'unpublish', version: field.publishedVersion }
      : { kind: 'none' };
  return canPublish
    ? { kind: 'publish', text, draftVersion: field.draftVersion }
    : { kind: 'draft', text, draftVersion: field.draftVersion };
}
