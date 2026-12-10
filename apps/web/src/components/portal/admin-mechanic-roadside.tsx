'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { adminApi, type ResponseSchema } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { useAdminCan } from '@/lib/use-admin-permissions';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';

/**
 * Admin → Partners → Mechanics: the roadside profile of one approved mechanic (founder 2026-12-10) with a staff
 * override to switch it off (reason required, version checked, audited by the API). Pausing the mechanic is the lasting
 * control; this only turns the profile off. Shown only when the mechanic has saved a roadside profile.
 */
export interface AdminMechanicRsaProfile {
  enabled: boolean;
  availableNow: boolean;
  vehicleTypes: string[];
  problemTypes: string[];
  version: number;
}

export interface AdminMechanicRsaList {
  profiles: Record<string, AdminMechanicRsaProfile>;
}

export const ADMIN_MECHANIC_RSA: ResponseSchema<AdminMechanicRsaList> = {
  safeParse: (v) =>
    typeof v === 'object' && v !== null && 'profiles' in v
      ? { success: true, data: v as AdminMechanicRsaList }
      : { success: false },
};

const ANY: ResponseSchema<unknown> = { safeParse: (data) => ({ success: true, data }) };

export function MechanicRoadsideLine({
  code,
  profile,
  onChanged,
}: {
  code: string;
  profile: AdminMechanicRsaProfile | undefined;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('roadside');
  const locale = useLocale();
  const may = useAdminCan('partner_standing');
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!profile) return null;
  const id = `mech-rsa-${code}`;

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!profile || reason.trim().length < 5) {
      setMsg({ ok: false, text: t('admin_mechanicSwitchOffReason') });
      document.getElementById(`${id}-reason`)?.focus();
      return;
    }
    setBusy(true);
    const res = await adminApi(locale, `/admin/mechanics/${code}/roadside-off`, ANY, {
      method: 'POST',
      body: { reason: reason.trim(), expectedVersion: profile.version },
    });
    setBusy(false);
    if (!res.ok) {
      setMsg({ ok: false, text: t('err_generic') });
      return;
    }
    track('click', { id: 'admin_mechanic_rsa_off', path: window.location.pathname });
    setOpen(false);
    setReason('');
    setMsg({ ok: true, text: t('admin_mechanicSwitchedOff') });
    await onChanged();
  }

  return (
    <div className="mt-3 border-t border-line-card pt-3 text-sm">
      <p className="font-bold">
        {t('admin_mechanicProfile')}
        {': '}
        <span className="font-normal">
          {profile.enabled ? t('ws_takeRoadside') : '-'}
          {profile.enabled && profile.availableNow ? ` · ${t('mech_available')}` : ''}
          {profile.vehicleTypes.length > 0 ? ` · ${profile.vehicleTypes.join(', ')}` : ''}
        </span>
      </p>
      {msg ? (
        <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'text-success' : 'text-error'}>
          {msg.text}
        </p>
      ) : null}
      {may && profile.enabled && !open ? (
        <button
          type="button"
          data-disclosure-trigger={`rsa-off-${id}`}
          className={`${portalQuiet} mt-2`}
          onClick={() => {
            setOpen(true);
            setMsg(null);
          }}
        >
          {t('admin_mechanicSwitchOff')}
        </button>
      ) : null}
      {open ? (
        <form onSubmit={(e) => void submit(e)} className="mt-2 space-y-2">
          <label className="block font-bold" htmlFor={`${id}-reason`}>
            {t('admin_mechanicSwitchOffReason')}
            <input
              id={`${id}-reason`}
              className={portalField}
              maxLength={200}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
              }}
            />
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={portalPrimary} disabled={busy}>
              {t('admin_mechanicSwitchOff')}
            </button>
            <button
              type="button"
              data-panel-cancel={`rsa-off-${id}`}
              className={portalQuiet}
              onClick={() => {
                setOpen(false);
              }}
            >
              {t('admin_closeForm')}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
