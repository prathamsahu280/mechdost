import type { UstaadClient } from './client';

/**
 * Data saver is the member's own choice, stored with them (`ustaad_members.data_saver`), so it follows them to another phone and
 * starts as the admin setting says (founder 2026-12-24). Before that it was kept on each phone under this key: such a choice is
 * still theirs, so the Learn page saves it once and forgets the key.
 */
const DEVICE_KEY = 'mechdost-ustaad-data-saver';

/** Read inside the `try` below: with storage blocked, touching `window.localStorage` itself throws. */
const phone = () => window.localStorage;

/** The choice made on this phone before the change; null when there is none (or the storage is blocked). */
export function deviceSaverChoice(storage: () => Pick<Storage, 'getItem'> = phone): boolean | null {
  try {
    const v = storage().getItem(DEVICE_KEY);
    return v === 'on' ? true : v === 'off' ? false : null;
  } catch {
    return null;
  }
}

export function forgetDeviceSaver(storage: () => Pick<Storage, 'removeItem'> = phone): void {
  try {
    storage().removeItem(DEVICE_KEY);
  } catch {
    // Storage blocked: there was nothing to read either.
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
