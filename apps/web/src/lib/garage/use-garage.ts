'use client';

import { useLocale } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGarageRules } from '@/demo/garage-rules';
import { updateVehicle, useSession } from '@/demo/session';
import { DATA_MODE } from '../data-mode';
import * as api from './api';
import { demoGarageVehicle, demoScore, paperStatus } from './demo';
import type {
  GarageDto,
  GarageVehicleDto,
  PaperDto,
  PaperInput,
  ReminderPrefsDto,
  ServiceLogDto,
  ServiceLogInput,
} from './types';
import { PAPER_LEAD_DAYS, daysUntil, markPartsDone, todayIst } from './view';

export type GarageLoad = { state: 'loading' } | { state: 'error' } | { state: 'ready'; garage: GarageDto };

/** Everything the garage screens can change. Each returns true when the change was saved. */
export interface GarageActions {
  odometer: (vehicleId: string, km: number) => Promise<boolean>;
  paper: (vehicleId: string, input: PaperInput) => Promise<boolean>;
  log: (vehicleId: string, input: ServiceLogInput) => Promise<boolean>;
  /** Remove an entry the owner logged (the entry's id and version); MechDost jobs are never removable. */
  removeLog: (vehicleId: string, entry: ServiceLogDto) => Promise<boolean>;
  /** Give or withdraw the "use AI on my vehicle records" consent. */
  aiConsent: (granted: boolean) => Promise<boolean>;
  reminder: (vehicleId: string, reminderId: string, action: 'done' | 'snooze') => Promise<boolean>;
  prefs: (vehicleId: string, prefs: ReminderPrefsDto) => Promise<boolean>;
  /** Flag the workshop check (its id) the card shows. */
  flag: (vehicleId: string, checkId: string, reason: string, note: string) => Promise<boolean>;
  copyUrl: (vehicleId: string, paper: PaperDto) => Promise<string | null>;
}

/** "Snooze" on the reminders tab: one week. */
const SNOOZE_DAYS = 7;

type Edit = (v: GarageVehicleDto) => GarageVehicleDto;

/** Demo: sample garage per saved vehicle; changes are kept in memory for the visit (nothing is sent anywhere). */
function useDemoGarage(): { load: GarageLoad; actions: GarageActions; reload: () => void } {
  const session = useSession();
  const { bayLightCord } = useGarageRules();
  const hi = useLocale() === 'hi';
  const now = useRef(new Date());
  const [edits, setEdits] = useState<Record<string, Edit[]>>({});
  const [consent, setConsent] = useState(false);
  const copies = useRef(new Map<string, string>());

  const vehicles = useMemo(
    () =>
      (session?.vehicles ?? []).map((v) =>
        (edits[v.id] ?? []).reduce((acc, e) => e(acc), demoGarageVehicle(v, now.current, hi)),
      ),
    [session?.vehicles, edits, hi],
  );
  const push = useCallback((id: string, edit: Edit) => {
    setEdits((all) => ({ ...all, [id]: [...(all[id] ?? []), edit] }));
    return Promise.resolve(true);
  }, []);

  const actions: GarageActions = useMemo(
    () => ({
      odometer: (id, km) => {
        updateVehicle(id, { odometerKm: km });
        return push(id, (v) => ({ ...v, odometerKm: km, odometerUpdatedAt: todayIst() }));
      },
      paper: (id, input) => {
        if (input.photo) copies.current.set(`${id}:${input.kind}`, URL.createObjectURL(input.photo));
        return push(id, (v) => {
          const days = daysUntil(input.validUntil);
          const next: PaperDto = {
            id: null,
            version: null,
            kind: input.kind,
            status: paperStatus(days, PAPER_LEAD_DAYS[input.kind]),
            validUntil: input.validUntil,
            daysLeft: days,
            issuer: input.issuer || null,
            last4: input.last4 || null,
            facts: input.facts,
            hasCopy: input.photo !== null || v.papers.find((p) => p.kind === input.kind)?.hasCopy === true,
          };
          const papers = [...v.papers.filter((p) => p.kind !== input.kind), next];
          return { ...v, papers, score: demoScore(v.parts, papers, v.services, now.current) };
        });
      },
      log: (id, input) =>
        push(id, (v) => {
          const entry: ServiceLogDto = {
            id: `log-${globalThis.crypto.randomUUID()}`,
            date: input.date,
            km: input.km,
            workshopName: input.workshopName || null,
            source: 'owner',
            code: null,
            totalPaise:
              input.labourPaise === null && input.partsPaise === null
                ? null
                : (input.labourPaise ?? 0) + (input.partsPaise ?? 0),
            labourPaise: input.labourPaise,
            partsPaise: input.partsPaise,
            items: input.items,
            note: input.note || null,
            version: 1,
          };
          const services = [entry, ...v.services];
          const parts = markPartsDone(v.parts, input.partsDone, input.date);
          return { ...v, parts, services, score: demoScore(parts, v.papers, services, now.current) };
        }),
      removeLog: (id, entry) =>
        push(id, (v) => {
          const services = v.services.filter((s) => s.id !== entry.id);
          return { ...v, services, score: demoScore(v.parts, v.papers, services, now.current) };
        }),
      aiConsent: (granted) => {
        setConsent(granted);
        return Promise.resolve(true);
      },
      reminder: (id, reminderId, action) =>
        push(id, (v) => ({
          ...v,
          reminders: v.reminders.map((r) =>
            r.id === reminderId
              ? {
                  ...r,
                  status: action === 'done' ? 'done' : 'snoozed',
                  snoozedUntil: action === 'snooze' ? todayIst(new Date(Date.now() + 7 * 86_400_000)) : null,
                }
              : r,
          ),
        })),
      prefs: (id, prefs) => push(id, (v) => ({ ...v, reminderPrefs: prefs })),
      flag: (id, checkId) =>
        push(id, (v) => ({
          ...v,
          parts: v.parts.map((p) => (p.checkId === checkId ? { ...p, flagged: true } : p)),
        })),
      copyUrl: (id, paper) => Promise.resolve(copies.current.get(`${id}:${paper.kind}`) ?? null),
    }),
    [push],
  );

  const load: GarageLoad = session
    ? {
        state: 'ready',
        garage: { vehicles, aiEnabled: false, aiConsent: consent, vehiclePhotos: true, bayLightCord },
      }
    : { state: 'loading' };
  return { load, actions, reload: () => undefined };
}

/** Real mode: `/v1/me/garage*`; every save reloads the garage so the screen shows what the server holds. */
function useApiGarage(): { load: GarageLoad; actions: GarageActions; reload: () => void } {
  const locale = useLocale();
  const [load, setLoad] = useState<GarageLoad>({ state: 'loading' });
  const reload = useCallback(() => {
    // The first load takes the request started when this module loaded (I7), unless it failed (then ask again).
    const early = api.takePrimedGarage(locale);
    const pending = early
      ? early.then((res) => (res.ok ? res : api.fetchGarage(locale)))
      : api.fetchGarage(locale);
    void pending.then((res) => {
      setLoad((prev) =>
        res.ok ? { state: 'ready', garage: res.data } : prev.state === 'ready' ? prev : { state: 'error' },
      );
    });
  }, [locale]);
  useEffect(() => {
    reload();
  }, [reload]);

  const actions: GarageActions = useMemo(() => {
    const done = async (pending: Promise<{ ok: boolean }>) => {
      const res = await pending;
      if (res.ok) reload();
      return res.ok;
    };
    return {
      odometer: (id, km) => done(api.postOdometer(locale, id, km)),
      paper: async (id, input) => {
        const { photo, ...rest } = input;
        const saved = await api.savePaper(locale, id, rest);
        if (saved.ok && photo) await api.uploadPaperPhoto(locale, id, saved.id, photo);
        if (saved.ok) reload();
        return saved.ok;
      },
      log: (id, input) => done(api.postServiceLog(locale, id, input)),
      removeLog: (id, entry) =>
        entry.version === null
          ? Promise.resolve(false)
          : done(api.deleteServiceLog(locale, id, entry.id, entry.version)),
      aiConsent: (granted) => done(api.putAiConsent(locale, granted)),
      reminder: (id, key, action) => done(api.postReminderAction(locale, id, key, action, SNOOZE_DAYS)),
      prefs: (_id, prefs) => done(api.saveReminderPrefs(locale, prefs)),
      flag: (id, checkId, reason, note) => done(api.postFlag(locale, id, checkId, reason, note)),
      copyUrl: (id, paper) =>
        paper.id === null ? Promise.resolve(null) : api.paperCopyUrl(locale, id, paper.id),
    };
  }, [locale, reload]);
  return { load, actions, reload };
}

/**
 * Real mode, on /garage: start the garage request as this module loads (before hydration and the first effect), so
 * the answer is on its way while React mounts (simulation I7, 2026-11-29: it used to start 620-720 ms in).
 */
if (DATA_MODE === 'api' && typeof window !== 'undefined') {
  const m = /^\/(?:(hi)\/)?garage\/?$/.exec(window.location.pathname);
  if (m) api.primeGarage(m[1] === 'hi' ? 'hi' : 'en');
}

/** One hook for both modes; `DATA_MODE` is a build constant, so the other mode's code is dropped from the bundle. */
export const useGarage = DATA_MODE === 'api' ? useApiGarage : useDemoGarage;
