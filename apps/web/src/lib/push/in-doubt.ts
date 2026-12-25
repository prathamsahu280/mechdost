/**
 * A session that ended although nobody could say whether the person is still signed in (the browser's database could not be
 * read) leaves push on, with a note whose it is. The next sign-in reads the note (`sign-in-over.ts`), and so does the next page
 * load where somebody is signed in (`leftover.ts`): the same person keeps their push, for anybody else it stops.
 */
const OWNER = 'md.push.of';

export function notePushOwner(accountId: string): void {
  try {
    localStorage.setItem(OWNER, accountId);
  } catch {
    // Storage blocked: this browser keeps no push either.
  }
}

/** The account noted, or null. */
export function notedPushOwner(): string | null {
  try {
    return localStorage.getItem(OWNER);
  } catch {
    return null;
  }
}

/** The account noted, once: the sign-in that asks settles it. */
export function takePushOwner(): string | null {
  const owner = notedPushOwner();
  try {
    localStorage.removeItem(OWNER);
  } catch {
    // Storage blocked: nothing was noted.
  }
  return owner;
}
