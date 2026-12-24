import type { UstaadClient } from './client';

/**
 * Data saver is the member's own choice, stored with them (`ustaad_members.data_saver`), so it follows them to another phone and
 * starts as the admin setting says (founder 2026-12-24). Before that it was kept on the phone under this key, for whoever used the
 * phone: it says nothing about this member, so it is only removed, never read.
 */
export function forgetDeviceSaver(
  // Read inside the `try`: with storage blocked, touching `window.localStorage` itself throws.
  storage: () => Pick<Storage, 'removeItem'> = () => window.localStorage,
): void {
  try {
    storage().removeItem('mechdost-ustaad-data-saver');
  } catch {
    // Storage blocked: there is nothing to remove.
  }
}

/** Saves the choice; tried once more when the member's record changed in between (another screen saved). */
export async function saveDataSaver(
  client: Pick<UstaadClient, 'choices' | 'saveChoices'>,
  on: boolean,
): Promise<{ ok: true } | { ok: false; code: string }> {
  for (let attempt = 0; ; attempt += 1) {
    const now = await client.choices();
    if (!now.ok) return { ok: false, code: now.code };
    const r = await client.saveChoices({ dataSaver: on, expectedVersion: now.data.version });
    if (r.ok) return { ok: true };
    if (r.code !== 'STALE_MEMBER' || attempt > 0) return { ok: false, code: r.code };
  }
}
