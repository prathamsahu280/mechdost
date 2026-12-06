/**
 * Page links inside assistant answers (spec 18, founder 2026-12-06). The API names pages in the reply text and sends
 * `links` (destination id, site path, page name, where the name sits, whether the person asked to go there); the
 * allowlist and the role check are on the server (`@mechdost/shared/assistant-pages`). Here the browser trusts nothing:
 * a link is kept only when its href is a plain site path and its id a destination code, and it is drawn in place only
 * when the name really is at `start` in the text; any other link becomes a chip under the answer. Pure (unit tested in
 * `test/assistant-reply-links.test.ts`) and free of the destination table, so the lazy panel chunk stays small.
 */

export interface ReplyPageLink {
  id: string;
  href: string;
  label: string;
  start: number | null;
  open: boolean;
  /** "Open Find workshops" for an open request, in the reply's language. */
  action: string | null;
}

export type ReplySegment = { kind: 'text'; text: string } | { kind: 'link'; link: ReplyPageLink };

const MAX_LINKS = 8;

/** A path on this site: one leading slash, no scheme, no `//host`, no backslash, nothing but path characters. */
export function isSitePath(href: string): boolean {
  return (
    href.length > 0 &&
    href.length <= 200 &&
    /^\/(?![/\\])[A-Za-z0-9\-._~/?#=&%+]*$/u.test(href) &&
    !href.includes('//') &&
    !href.includes('\\')
  );
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Reads `links` from the API answer defensively (never trusts its shape). */
export function parsePageLinks(value: unknown): ReplyPageLink[] {
  if (!Array.isArray(value)) return [];
  const out: ReplyPageLink[] = [];
  for (const l of value.slice(0, MAX_LINKS)) {
    if (
      !isRecord(l) ||
      typeof l.id !== 'string' ||
      !/^[a-z0-9_]{1,60}$/u.test(l.id) ||
      typeof l.href !== 'string' ||
      !isSitePath(l.href) ||
      typeof l.label !== 'string' ||
      !l.label.trim() ||
      l.label.length > 80
    )
      continue;
    const start = typeof l.start === 'number' && Number.isInteger(l.start) && l.start >= 0 ? l.start : null;
    const open = l.open === true;
    const action =
      open && typeof l.action === 'string' && l.action.trim() && l.action.length <= 120 ? l.action : null;
    out.push({ id: l.id, href: l.href, label: l.label, start, open, action });
  }
  return out;
}

/** The reply text cut into plain text and in-place links (in order, never overlapping). */
export function segmentReply(text: string, links: readonly ReplyPageLink[]): ReplySegment[] {
  const placed = links
    .filter((l) => l.start !== null && text.slice(l.start, l.start + l.label.length) === l.label)
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  const out: ReplySegment[] = [];
  let at = 0;
  for (const link of placed) {
    const start = link.start ?? 0;
    if (start < at) continue;
    if (start > at) out.push({ kind: 'text', text: text.slice(at, start) });
    out.push({ kind: 'link', link });
    at = start + link.label.length;
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) });
  return out;
}

/**
 * What goes under the answer: an "Open {page}" button per page the person asked to go to (one per page), and a chip
 * for a page that could not be linked in the text.
 */
export function replyActions(
  text: string,
  links: readonly ReplyPageLink[],
): { opens: ReplyPageLink[]; extra: ReplyPageLink[] } {
  const inline = new Set(segmentReply(text, links).flatMap((s) => (s.kind === 'link' ? [s.link] : [])));
  const seen = new Set<string>();
  const opens = links.filter((l) => l.open && l.action !== null && !seen.has(l.id) && seen.add(l.id));
  const extra = links.filter((l) => !inline.has(l) && !seen.has(l.id) && seen.add(l.id));
  return { opens, extra };
}
