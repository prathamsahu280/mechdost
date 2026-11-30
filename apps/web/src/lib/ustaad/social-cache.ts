/**
 * Last good answer of a network list, kept for this tab (module memory, not storage), so a screen the member comes
 * back to shows what it showed before and refreshes quietly instead of flashing skeletons (founder video 2026-11-30:
 * "Today at the garages" turned into three grey circles every time Home was opened again). It belongs to the signed-in
 * member: sign-out and a session that ended clear it (`forgetAccountOnDevice`, security review 2026-11-30).
 */
const last = new Map<string, unknown>();

const slot = (locale: string, key: string) => `${locale}:${key}`;

export function rememberSocial(locale: string, key: string, data: unknown): void {
  last.set(slot(locale, key), data);
}

/** The first state of a loader: the remembered answer when there is one, else "loading". */
export function initialSocial(
  locale: string,
  key: string,
): { state: 'loading' } | { state: 'ok'; data: unknown } {
  const k = slot(locale, key);
  return last.has(k) ? { state: 'ok', data: last.get(k) } : { state: 'loading' };
}

/** Clears every remembered answer (sign-out, session ended; tests). */
export function forgetSocial(): void {
  last.clear();
}
