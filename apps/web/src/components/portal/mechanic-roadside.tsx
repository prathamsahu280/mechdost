'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { RSA_PROBLEM_TYPES, type RsaProblemType } from '@mechdost/shared/rsa';
import { VEHICLE_TYPES, type VehicleType } from '@mechdost/shared/vehicles';
import { track } from '@/lib/analytics';
import {
  roadsideCall,
  roadsideErrorKey,
  type MechanicRoadsideProfile,
  type RoadsideMechanicOverview,
} from '@/lib/roadside';
import { portalCard, portalPrimary } from './portal-styles';
import { Job, Offer, type Act } from './workshop-roadside';

const POLL_MS = 10_000;

/**
 * Roadside jobs for an individual mechanic (founder 2026-12-10, spec 22 "Responder kinds"): one switch, "Available
 * now", the vehicle and problem types they take, then the offers MechDost staff send them (accept or decline inside the
 * timer) and the active job (customer point with a navigation link, arrival code, bill lines, cash). No location is
 * asked or stored; staff route by the PIN area of the mechanic's application. Calm UI: the offers come first.
 */
export function MechanicRoadside() {
  const t = useTranslations('roadside');
  const locale = useLocale();
  const [data, setData] = useState<RoadsideMechanicOverview | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'not_mechanic' | 'error'>('loading');
  const [msg, setMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const seen = useRef(new Set<string>());
  const load = useCallback(async () => {
    const res = await roadsideCall<RoadsideMechanicOverview>(locale, '/mechanic/roadside');
    if (res.ok) {
      setData(res.data);
      setState('ok');
    } else setState(res.code === 'NOT_A_MECHANIC' || res.code === 'FORBIDDEN' ? 'not_mechanic' : 'error');
  }, [locale]);
  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), POLL_MS);
    return () => {
      window.clearInterval(id);
    };
  }, [load]);
  useEffect(() => {
    for (const o of data?.offers ?? [])
      if (!seen.current.has(o.code)) {
        seen.current.add(o.code);
        track('mechanic_rsa_offer_seen', { requestCode: o.code });
      }
  }, [data]);

  const act: Act = async (code, path, body) => {
    setMsg(null);
    const res = await roadsideCall(locale, `/mechanic/roadside/requests/${code}/${path}`, {
      method: 'POST',
      ...(body === undefined ? {} : { body }),
    });
    if (!res.ok) setMsg(roadsideErrorKey(res.code));
    await load();
  };

  const profile = data?.profiles[0];
  return (
    <section className={`${portalCard} space-y-5`} aria-labelledby="rsa-mech">
      <div>
        <h1 id="rsa-mech" className="font-heading text-lg font-extrabold text-ink">
          {t('mech_title')}
        </h1>
        <p className="mt-1 text-sm text-muted">{t('mech_intro')}</p>
      </div>
      {state === 'loading' ? <div className="skeleton h-24 rounded-card" aria-hidden="true" /> : null}
      {state === 'not_mechanic' ? <p className="text-sm">{t('mech_notMechanic')}</p> : null}
      {state === 'error' ? (
        <p role="alert" className="text-sm font-bold text-error">
          {t('err_generic')}
        </p>
      ) : null}
      {msg ? (
        <p role="alert" className="text-sm font-bold text-error">
          {t(msg as 'err_generic')}
        </p>
      ) : null}
      {state === 'ok' && data && profile ? (
        profile.switchedOn ? (
          <>
            <div>
              <h2 className="font-bold">{t('ws_offers')}</h2>
              {data.offers.length === 0 ? (
                <p className="mt-1 text-sm text-muted">{t('mech_noOffers')}</p>
              ) : null}
              <ul className="mt-2 space-y-3" aria-live="polite">
                {data.offers.map((o) => (
                  <Offer key={o.code} o={o} act={act} />
                ))}
              </ul>
            </div>
            <div>
              <h2 className="font-bold">{t('mech_jobs')}</h2>
              {data.jobs.length === 0 ? <p className="mt-1 text-sm text-muted">{t('mech_noJobs')}</p> : null}
              <ul className="mt-2 space-y-3">
                {data.jobs.map((j) => (
                  <Job key={j.code} j={j} act={act} />
                ))}
              </ul>
            </div>
            <ProfileForm
              key={profile.version}
              p={profile}
              notice={notice}
              onNotice={setNotice}
              onSaved={() => void load()}
            />
          </>
        ) : (
          <p className="text-sm">{t('mech_closed')}</p>
        )
      ) : null}
    </section>
  );
}

/** The save result, kept by the page: the form is re-created (keyed by version) when the reload after a save lands. */
interface Notice {
  ok: boolean;
  key: string;
}

function ProfileForm({
  p,
  notice: msg,
  onNotice: setMsg,
  onSaved,
}: {
  p: MechanicRoadsideProfile;
  notice: Notice | null;
  onNotice: (n: Notice | null) => void;
  onSaved: () => void;
}) {
  const t = useTranslations('roadside');
  const locale = useLocale();
  const [s, setS] = useState(p);
  const toggle = <K extends 'vehicleTypes' | 'problemTypes'>(
    key: K,
    value: K extends 'vehicleTypes' ? VehicleType : RsaProblemType,
  ) => {
    setS((cur) => {
      const list = cur[key] as readonly string[];
      const next = list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
      return { ...cur, [key]: next };
    });
  };
  const save = async (e: SyntheticEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await roadsideCall<{ version: number }>(
      locale,
      `/mechanic/roadside/profile/${s.applicationId}`,
      {
        method: 'PUT',
        body: {
          enabled: s.enabled,
          availableNow: s.availableNow,
          vehicleTypes: s.vehicleTypes,
          problemTypes: s.problemTypes,
          version: s.version,
        },
      },
    );
    if (res.ok) {
      setMsg({ ok: true, key: 'ws_saved' });
      onSaved();
    } else setMsg({ ok: false, key: roadsideErrorKey(res.code) });
  };
  return (
    <form
      onSubmit={(e) => void save(e)}
      className="space-y-3 border-t border-line-card pt-4"
      aria-label={t('mech_takeRoadside')}
    >
      {!p.standingOk ? <p className="text-sm font-bold text-error">{t('mech_paused')}</p> : null}
      {p.pincode ? <p className="text-sm text-muted">{t('mech_area', { pincode: p.pincode })}</p> : null}
      <label className="flex min-h-11 items-center gap-3 text-sm font-bold">
        <input
          type="checkbox"
          checked={s.enabled}
          onChange={(e) => {
            setS({ ...s, enabled: e.target.checked });
          }}
        />
        {t('mech_takeRoadside')}
      </label>
      <div>
        <label className="flex min-h-11 items-center gap-3 text-sm font-bold">
          <input
            type="checkbox"
            checked={s.availableNow}
            aria-describedby="mech-avail-hint"
            onChange={(e) => {
              setS({ ...s, availableNow: e.target.checked });
            }}
          />
          {t('mech_available')}
        </label>
        <p id="mech-avail-hint" className="text-xs text-muted">
          {t('mech_availableHint')}
        </p>
      </div>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="text-sm font-bold">{t('vehicleTitle')}</legend>
        {VEHICLE_TYPES.map((vt) => (
          <label key={vt} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={s.vehicleTypes.includes(vt)}
              onChange={() => {
                toggle('vehicleTypes', vt);
              }}
            />
            {vt}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="text-sm font-bold">{t('ws_problems')}</legend>
        {RSA_PROBLEM_TYPES.filter((x) => x !== 'needs_towing').map((x) => (
          <label key={x} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={s.problemTypes.includes(x)}
              onChange={() => {
                toggle('problemTypes', x);
              }}
            />
            {t(`problem_${x}` as 'problem_unknown')}
          </label>
        ))}
      </fieldset>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          className={portalPrimary}
          disabled={s.vehicleTypes.length === 0 || s.problemTypes.length === 0}
        >
          {t('set_save')}
        </button>
        {msg ? (
          <p
            role={msg.ok ? 'status' : 'alert'}
            className={`text-sm font-bold ${msg.ok ? 'text-success' : 'text-error'}`}
          >
            {t(msg.key as 'err_generic')}
          </p>
        ) : null}
      </div>
    </form>
  );
}
