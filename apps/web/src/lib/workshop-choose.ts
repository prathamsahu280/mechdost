/**
 * "Let MechDost choose" on /workshops: which block offers it, and the address of its pop-up (founder 2026-12-25: "make it
 * a pop up", "why is this there twice"). The address is the only state: Back closes the pop-up, a shared link opens it, and
 * the history entry says which button made it, so closing goes back exactly when a button had opened it.
 */
export type ChooseEntry = 'empty' | 'card' | 'not_sure' | 'link';

/** One offer per state: with nothing found the empty state's own button is it; home visits have none, only a sentence. */
export function chooseCard(s: {
  home: boolean;
  noneFound: boolean;
  service: boolean;
}): 'none' | 'top' | 'below' | 'home_note' {
  if (s.home) return 'home_note';
  if (s.noneFound) return 'none';
  return s.service ? 'top' : 'below';
}

/** `describe=1` is "Not sure what is wrong?" (nothing filled in); `choose=1` is every other button. */
export const chooseIsOpen = (q: Pick<URLSearchParams, 'get'>): boolean =>
  q.get('choose') === '1' || q.get('describe') === '1';

const pathOf = (url: URL) => `${url.pathname}${url.search}`;

export function chooseOpenUrl(href: string, entry: ChooseEntry, vehicle?: '2W' | '4W'): string {
  const url = new URL(href);
  url.searchParams.delete('open');
  url.searchParams.set(entry === 'not_sure' ? 'describe' : 'choose', '1');
  if (vehicle) url.searchParams.set('vehicle', vehicle);
  return pathOf(url);
}

export function chooseClosedUrl(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('choose');
  url.searchParams.delete('describe');
  return pathOf(url);
}

/** Who opened the pop-up of this history entry; `link` = it was opened by its address. */
export function chooseEntry(state: unknown): ChooseEntry {
  const v = (state as { mdChoose?: unknown } | null | undefined)?.mdChoose;
  return v === 'empty' || v === 'card' || v === 'not_sure' ? v : 'link';
}

export function openChoose(entry: Exclude<ChooseEntry, 'link'>, vehicle?: '2W' | '4W'): void {
  window.history.pushState({ mdChoose: entry }, '', chooseOpenUrl(window.location.href, entry, vehicle));
}

export function closeChoose(): void {
  if (chooseEntry(window.history.state) === 'link')
    window.history.replaceState(null, '', chooseClosedUrl(window.location.href));
  else window.history.back();
}
