/**
 * Whose Mechanic Network answers are remembered in this tab (the signed-in account's id, null when signed out). A tiny
 * module on its own: the session code that runs on every page binds the account here without pulling in the cache itself
 * (`social-cache.ts`, loaded with the network screens only), which listens for a change and drops what it holds.
 * The site-wide account switch (reload, payments, typing) is `lib/auth/account-switch.ts`.
 */
import { noteAccount } from '@/lib/auth/account-switch';

let owner: string | null = null;
let known = false;
const listeners = new Set<() => void>();

export function bindSocialOwner(accountId: string | null): void {
  const first = !known;
  known = true;
  if (accountId === owner) return;
  owner = accountId;
  for (const l of listeners) l();
  noteAccount(accountId, first);
}

export const socialOwner = (): string | null => owner;

export function onSocialOwnerChange(listener: () => void): void {
  listeners.add(listener);
}
