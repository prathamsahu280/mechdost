/**
 * The admin screens this person opened last on this device (founder 2026-12-25), offered first when the search box of
 * the admin is empty. Codes only (`orders`, `customers.tab.cod`), never what was typed. Kept like the shop search's
 * recent list; cleared on sign-out, when a session ends and when another person signs in (`forgetAccountKeys`).
 */
export const ADMIN_RECENT_KEY = 'md-admin-recent';
export const ADMIN_RECENT_MAX = 6;
const CODE = /^[a-z][A-Za-z0-9_.:-]{0,79}$/u;

const sectionOf = (id: string) => id.split('.', 1)[0] ?? id;

export function readAdminRecent(): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(ADMIN_RECENT_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null || !('ids' in raw) || !Array.isArray(raw.ids)) return [];
    return raw.ids
      .filter((id): id is string => typeof id === 'string' && CODE.test(id))
      .slice(0, ADMIN_RECENT_MAX);
  } catch {
    return [];
  }
}

function write(ids: readonly string[]): void {
  try {
    window.localStorage.setItem(ADMIN_RECENT_KEY, JSON.stringify({ v: 1, ids }));
  } catch {
    // Private mode or storage full: the list is a convenience only.
  }
}

/** Newest first, each place once, at most `ADMIN_RECENT_MAX`. */
export function withRecent(list: readonly string[], id: string): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, ADMIN_RECENT_MAX);
}

/** A place chosen in the search (a tab or a settings category keeps its own code). */
export function rememberPlace(id: string): void {
  write(withRecent(readAdminRecent(), id));
}

/**
 * A screen opened in any other way. Home is always one click away and is not kept; a screen that the newest entry
 * already belongs to is not kept twice (the search wrote "Customers, cash on delivery" a moment before).
 */
export function rememberScreen(section: string): void {
  if (section === 'overview') return;
  const list = readAdminRecent();
  if (list[0] !== undefined && sectionOf(list[0]) === section) return;
  write(withRecent(list, section));
}
