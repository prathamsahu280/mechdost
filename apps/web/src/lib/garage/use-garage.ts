'use client';

import { useLocale } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { PAPER_LEAD_DAYS, daysUntil, todayIst } from './view';

export type GarageLoad = { state: 'loading' } | { state: 'error' } | { state: 'ready'; garage: GarageDto };

/** Everything the garage screens can change. Each returns true when the change was saved. */
export interface GarageActions {
  odometer: (vehicleId: string, km: number) => Promise<boolean>;
  paper: (vehicleId: string, input: PaperInput) => Promise<boolean>;
  log: (vehicleId: string, input: ServiceLogInput) => Promise<boolean>;
  reminder: (vehicleId: string, reminderId: string, action: 'done' | 'snooze') => Promise<boolean>;
  prefs: (vehicleId: string, prefs: ReminderPrefsDto) => Promise<boolean>;
  flag: (vehicleId: string, partCode: string, reason: string, note: string) => Promise<boolean>;
  copyUrl: (vehicleId: string, kind: string) => Promise<string | null>;
}

type Edit = (v: GarageVehicleDto) => GarageVehicleDto;

/** Demo: sample garage per saved vehicle; changes are kept in memory for the visit (nothing is sent anywhere). */
function useDemoGarage(): { load: GarageLoad; actions: GarageActions; reload: () => void } {
  const session = useSession();
  const hi = useLocale() === 'hi';
  const now = useRef(new Date());
  const [edits, setEdits] = useState<Record<string, Edit[]>>({});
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
            totalPaise: input.totalPaise,
            labourPaise: null,
            partsPaise: null,
            items: input.items,
            note: input.note || null,
          };
          const services = [entry, ...v.services];
          return { ...v, services, score: demoScore(v.parts, v.papers, services, now.current) };
        }),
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
      flag: (id, code) =>
        push(id, (v) => ({
          ...v,
          parts: v.parts.map((p) => (p.code === code ? { ...p, flagged: true } : p)),
        })),
      copyUrl: (id, kind) => Promise.resolve(copies.current.get(`${id}:${kind}`) ?? null),
    }),
    [push],
  );

  const load: GarageLoad = session
    ? { state: 'ready', garage: { vehicles, aiEnabled: false } }
    : { state: 'loading' };
  return { load, actions, reload: () => undefined };
}

/** Real mode: `/v1/me/garage*`; every save reloads the garage so the screen shows what the server holds. */
function useApiGarage(): { load: GarageLoad; actions: GarageActions; reload: () => void } {
  const locale = useLocale();
  const [load, setLoad] = useState<GarageLoad>({ state: 'loading' });
  const reload = useCallback(() => {
    void api.fetchGarage(locale).then((res) => {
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
        const saved = await api.putPaper(locale, id, rest);
        if (saved.ok && photo) await api.uploadPaperPhoto(locale, id, input.kind, photo);
        if (saved.ok) reload();
        return saved.ok;
      },
      log: (id, input) => done(api.postServiceLog(locale, id, input)),
      reminder: (_id, rid, action) => done(api.patchReminder(locale, rid, action)),
      prefs: (id, prefs) => done(api.putReminderPrefs(locale, id, prefs)),
      flag: (id, code, reason, note) => done(api.postPartFlag(locale, id, code, reason, note)),
      copyUrl: (id, kind) => api.paperCopyUrl(locale, id, kind),
    };
  }, [locale, reload]);
  return { load, actions, reload };
}

/** One hook for both modes; `DATA_MODE` is a build constant, so the other mode's code is dropped from the bundle. */
export const useGarage = DATA_MODE === 'api' ? useApiGarage : useDemoGarage;
