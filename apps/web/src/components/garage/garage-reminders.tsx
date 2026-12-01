'use client';

import { useTranslations } from 'next-intl';
import { track } from '@/lib/analytics';
import type { GarageVehicleDto, ReminderDto, ReminderPrefsDto } from '@/lib/garage/types';
import type { GarageActions } from '@/lib/garage/use-garage';
import {
  card,
  primary,
  quiet,
  useDateLabel,
  useLoose,
  useNumber,
  usePartName,
  type Loose,
} from './garage-ui';

function whyText(t: Loose, fmt: (n: number) => string, r: ReminderDto): string {
  const value = r.whyValue ?? 0;
  switch (r.why) {
    case 'paper_expiry':
      return value < 0 ? t('why_paper_expired', { days: -value }) : t('why_paper_expiry', { days: value });
    case 'part_due':
      return t('why_part_due', { pct: value });
    case 'service_km':
      return t('why_service_km', { km: fmt(value) });
    case 'service_time':
      return t('why_service_time');
    case 'km_update':
      return t('why_km_update', { days: value });
  }
}

function ReminderRow({
  vehicleId,
  r,
  actions,
}: {
  vehicleId: string;
  r: ReminderDto;
  actions: GarageActions;
}) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const partName = usePartName();
  const loose = useLoose();
  const name =
    r.kind === 'paper' ? loose(`paper_${r.subject}`) : r.kind === 'part' ? partName(r.subject) : '';
  const title =
    r.kind === 'service' ? t('rem_service') : r.kind === 'km' ? t('rem_km') : t(`rem_${r.kind}`, { name });
  const when =
    r.daysLeft === null ? null : r.daysLeft <= 0 ? t('inToday') : t('inDays', { days: r.daysLeft });
  const done = r.status === 'done';

  return (
    <li className={`${card} ${done ? 'opacity-70' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="font-heading text-base font-extrabold text-ink">{title}</h4>
        {when && !done ? (
          <span className="inline-flex min-h-7 items-center rounded-full bg-pill px-3 text-xs font-bold text-ink">
            {when}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-muted">
        <span className="font-bold text-ink">{t('whyLabel')}</span> {whyText(loose, fmt, r)}
      </p>
      {r.status === 'snoozed' && r.snoozedUntil ? (
        <p className="mt-1 text-xs text-muted">{t('snoozedUntil', { date: dateLabel(r.snoozedUntil) })}</p>
      ) : null}
      {done ? (
        <p className="mt-2 text-sm font-bold text-success">{t('remDone')}</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              void actions.reminder(vehicleId, r.id, 'done');
              track('click', { id: 'garage_reminder_done', path: window.location.pathname });
            }}
            className={primary}
          >
            {t('tickOff')}
          </button>
          {r.status === 'open' ? (
            <button
              type="button"
              onClick={() => {
                void actions.reminder(vehicleId, r.id, 'snooze');
                track('click', { id: 'garage_reminder_snooze', path: window.location.pathname });
              }}
              className={quiet}
            >
              {t('snooze')}
            </button>
          ) : null}
        </div>
      )}
    </li>
  );
}

type ChannelKey = 'inApp' | 'push' | 'email';
const CHANNELS: readonly ChannelKey[] = ['inApp', 'push', 'email'];

function Channels({ vehicle, actions }: { vehicle: GarageVehicleDto; actions: GarageActions }) {
  const t = useTranslations('garage');
  const prefs = vehicle.reminderPrefs;
  function save(next: ReminderPrefsDto, id: string) {
    void actions.prefs(vehicle.id, next);
    track('click', { id, path: window.location.pathname });
  }
  return (
    <section aria-labelledby="garage-channels-title" className={card}>
      <h3 id="garage-channels-title" className="font-heading text-lg font-extrabold text-ink">
        {t('channelsTitle')}
      </h3>
      <p className="mt-1 text-sm text-muted">{t('channelsNote')}</p>
      <ul className="mt-3 space-y-1">
        {CHANNELS.map((c) => (
          <li key={c}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold text-ink">
              <input
                type="checkbox"
                checked={prefs[c]}
                onChange={(e) => {
                  save({ ...prefs, [c]: e.target.checked }, `garage_channel_${c}`);
                }}
                className="size-5 accent-[var(--color-accent-button)]"
              />
              {t(`ch_${c}`)}
            </label>
          </li>
        ))}
        {(['whatsapp', 'sms'] as const).map((c) => (
          <li key={c} className="flex min-h-11 items-center gap-3 text-sm text-muted">
            <span aria-hidden="true" className="inline-block size-5 rounded-lg border border-line-card" />
            <span>
              {t(`ch_${c}`)} · <span className="font-bold">{t('comingSoon')}</span>
            </span>
          </li>
        ))}
      </ul>
      <fieldset className="mt-4">
        <legend className="text-sm font-bold text-ink">{t('leadTitle')}</legend>
        <div className="mt-1 flex flex-col gap-1">
          {(['standard', 'early'] as const).map((l) => (
            <label key={l} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
              <input
                type="radio"
                name="garage-lead"
                checked={prefs.leadDays === l}
                onChange={() => {
                  save({ ...prefs, leadDays: l }, `garage_lead_${l}`);
                }}
                className="size-5 accent-[var(--color-accent-button)]"
              />
              {t(`lead_${l}`)}
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}

/** Reminders: tick off or snooze, each with its reason; channels are opt-in and WhatsApp/SMS are honestly "coming soon". */
export function GarageReminders({ vehicle, actions }: { vehicle: GarageVehicleDto; actions: GarageActions }) {
  const t = useTranslations('garage');
  return (
    <div className="space-y-4">
      {vehicle.reminders.length === 0 ? (
        <div className={card}>
          <p className="text-sm font-bold text-ink">{t('remNone')}</p>
          <p className="text-sm text-muted">{t('remNoneHelp')}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {vehicle.reminders.map((r) => (
            <ReminderRow key={r.id} vehicleId={vehicle.id} r={r} actions={actions} />
          ))}
        </ul>
      )}
      <Channels vehicle={vehicle} actions={actions} />
    </div>
  );
}
