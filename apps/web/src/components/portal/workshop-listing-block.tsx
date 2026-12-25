'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  WorkshopChangeFiledDto,
  WorkshopProfilesDto,
  WorkshopProfileSavedDto,
  type WorkshopProfiles,
} from '@mechdost/shared/service-api';
import { addressPartErrors, composeAddressWithLandmark } from '@mechdost/shared/address-parts';
import type { Location } from '@mechdost/shared/partners';
import { listingStage, ownerNextStep, type WorkshopListing } from '@mechdost/shared/workshop-listing';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { listingSteps, type ListingStepState } from '@/lib/workshop-listing-view';
import { LocationPicker } from '../partners/location-picker';
import { Tier1Error } from '../workshops/tier1-error';
import { hoursFrom, WorkshopHoursFields } from './workshop-hours-fields';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';

type Profile = WorkshopProfiles['workshops'][number];
type Step = 'address' | 'pin' | 'hours';

/**
 * "Finish your listing" (spec 07, founder 2026-12-25: two approved workshops stood unseen for three days and nobody told
 * their owners). At the top of the portal's Today tab for every workshop customers cannot see: what is missing, whose turn it
 * is, and one button for the next step. Nothing for a workshop that is live, and nothing for staff of the workshop who may
 * not edit it (the API refuses them). The bell, the email and the WhatsApp message open it with `?listing=finish`.
 */
export function WorkshopListingBlocks() {
  const locale = useLocale();
  const [rows, setRows] = useState<Profile[]>([]);
  const [chatLink, setChatLink] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await adminApi(locale, '/workshop/profile', WorkshopProfilesDto);
    if (!res.ok) return;
    setRows(res.data.workshops);
    setChatLink(res.data.chatLink);
  }, [locale]);
  useEffect(() => {
    void load();
  }, [load]);
  const open = rows.flatMap((w) =>
    w.state && listingStage(w.state) !== 'live' ? [{ w, state: w.state }] : [],
  );
  return open.map(({ w, state }, i) => (
    <ListingCard
      key={w.workshopId}
      w={w}
      state={state}
      named={rows.length > 1}
      first={i === 0}
      // Our chat cannot tell which of several workshops a location belongs to.
      chatLink={rows.length === 1 ? chatLink : null}
      onSaved={load}
    />
  ));
}

const CIRCLE: Record<ListingStepState, string> = {
  done: 'bg-accent-soft text-accent-soft-text',
  next: 'bg-ink text-surface',
  waiting: 'bg-warning-bg text-warning',
  later: 'border border-input-border text-muted',
};

function ListingCard({
  w,
  state,
  named,
  first,
  chatLink,
  onSaved,
}: {
  w: Profile;
  state: WorkshopListing & { declined?: string | null | undefined };
  named: boolean;
  first: boolean;
  /** Our WhatsApp chat, as the second way to give the place; null = not offered. */
  chatLink: string | null;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations('workshopTier1');
  const locale = useLocale();
  const [open, setOpen] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const stage = listingStage(state);
  const next = ownerNextStep(state);
  const id = `listing-${w.workshopId}`;

  // Opened from the bell, the email or WhatsApp: start here, not at the page's heading.
  useEffect(() => {
    if (first && new URLSearchParams(window.location.search).get('listing') === 'finish')
      title.current?.focus();
  }, [first]);

  async function send(run: () => Promise<{ ok: true } | { ok: false; code: string }>, step: Step) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await run();
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      if (res.code === 'STALE_WORKSHOP' || res.code === 'CHANGE_PENDING') await onSaved();
      return;
    }
    track('workshop_listing_step', { step });
    setOpen(null);
    await onSaved();
    title.current?.focus(); // the form is gone: back to where the next step stands
  }
  const save = (body: Record<string, unknown>) =>
    adminApi(locale, `/workshop/profile/${encodeURIComponent(w.workshopId)}`, WorkshopProfileSavedDto, {
      method: 'PUT',
      body: { version: w.version, ...body },
    });
  const place = (at: Location) =>
    adminApi(
      locale,
      `/workshop/profile/${encodeURIComponent(w.workshopId)}/changes`,
      WorkshopChangeFiledDto,
      { method: 'POST', body: { kind: 'location', ...at } },
    );

  return (
    <section
      aria-labelledby={`${id}-title`}
      data-listing-stage={stage}
      className="rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6"
    >
      <h2
        id={`${id}-title`}
        ref={title}
        tabIndex={-1}
        data-dialog-title
        className="scroll-mt-28 font-heading text-xl font-extrabold text-ink"
      >
        {stage === 'stopped' ? t('listing_stoppedTitle') : t('listing_title')}
      </h2>
      <p className="mt-1 text-[15px] text-ink">
        {named ? (
          <strong data-user-content>{locale === 'hi' && w.nameHi ? w.nameHi : w.name}: </strong>
        ) : null}
        {stage === 'stopped'
          ? t('listing_stopped')
          : next === 'address' || next === 'pin'
            ? t('listing_lead')
            : t('listing_leadChecking')}
      </p>
      {stage === 'owner' && state.declined ? (
        <p className="mt-3 rounded-tile bg-warning-bg px-3 py-2 text-sm font-bold text-warning">
          {t('listing_declined')} <span data-user-content>{state.declined}</span>
        </p>
      ) : null}

      {stage === 'stopped' ? null : (
        <ol className="mt-4 grid gap-1">
          {listingSteps(state).map(({ id: step, state: s }, i) => (
            <li key={step} data-step={step} data-state={s} className="flex min-h-11 items-center gap-3">
              <span
                aria-hidden="true"
                className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-extrabold ${CIRCLE[s]}`}
              >
                {i + 1}
              </span>
              <span
                className={`min-w-0 flex-1 text-[15px] ${s === 'next' ? 'font-extrabold text-ink' : s === 'later' ? 'text-muted' : 'text-ink'}`}
              >
                {t(`listing_step_${step}`)}
              </span>
              {/* "Later" four times over says nothing to somebody who sees the empty circles. */}
              <span
                className={
                  s === 'later'
                    ? 'sr-only'
                    : `shrink-0 text-sm font-bold ${s === 'waiting' ? 'text-warning' : 'text-muted'}`
                }
              >
                {t(`listing_state_${s}`)}
              </span>
            </li>
          ))}
        </ol>
      )}

      {next && open === null ? (
        next === 'pin' ? (
          <div className="mt-4">
            <p className="mb-2 text-sm text-muted">{t('listing_pinHelp')}</p>
            <LocationPicker
              place="workshop"
              value={null}
              primary
              onChange={(at) => {
                void send(() => place(at), 'pin');
              }}
            />
            {chatLink ? (
              <p className="mt-3 text-sm text-muted">
                <a
                  href={chatLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-track="workshop_listing_chat"
                  className="inline-flex min-h-11 items-center font-bold text-accent-soft-text underline underline-offset-2"
                >
                  {t('listing_pinChat')}
                </a>
                <span className="block">{t('listing_pinChatHelp')}</span>
              </p>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            data-disclosure-trigger={id}
            data-track={`workshop_listing_${next}`}
            onClick={() => {
              setOpen(next);
            }}
            className={`${portalPrimary} mt-4`}
          >
            {t(`listing_do_${next}`)}
          </button>
        )
      ) : null}
      {open === 'address' ? (
        <AddressForm
          id={id}
          busy={busy}
          onCancel={() => {
            setOpen(null);
          }}
          onSend={(addressLine) => void send(() => save({ addressLine }), 'address')}
        />
      ) : null}
      {open === 'hours' ? (
        <HoursForm
          id={id}
          w={w}
          busy={busy}
          onCancel={() => {
            setOpen(null);
          }}
          onSend={(hours) => void send(() => save({ hours }), 'hours')}
        />
      ) : null}
      {error === 'LOCATION_OUTSIDE_REGION' ? (
        <p role="alert" className="mt-3 text-sm font-bold text-error">
          {t('listing_errOutside')}
        </p>
      ) : error ? (
        <div className="mt-3">
          <Tier1Error code={error} />
        </div>
      ) : null}
    </section>
  );
}

function Buttons({ id, busy, onCancel }: { id: string; busy: boolean; onCancel: () => void }) {
  const t = useTranslations('workshopTier1');
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="submit"
        aria-disabled={busy || undefined}
        className={`${portalPrimary} aria-disabled:cursor-wait aria-disabled:opacity-60`}
      >
        {busy ? t('saving') : t('listing_save')}
      </button>
      <button type="button" data-panel-cancel={id} onClick={onCancel} className={portalQuiet}>
        {t('listing_cancel')}
      </button>
    </div>
  );
}

/** The address in the parts Indian shops think in. The PIN code came with the application; changing it is a staff matter. */
function AddressForm({
  id,
  busy,
  onSend,
  onCancel,
}: {
  id: string;
  busy: boolean;
  onSend: (addressLine: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('workshopTier1');
  const [wrong, setWrong] = useState<readonly string[]>([]);
  function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const value = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    // The PIN is not asked here: a valid one stands in, so only the two parts are judged.
    const errors = addressPartErrors({ house: value('house'), street: value('street'), pincode: '492001' });
    flushSync(() => {
      setWrong(errors);
    });
    const first = errors[0];
    if (first) document.getElementById(`${id}-${first}`)?.focus();
    else onSend(composeAddressWithLandmark(value('house'), value('street'), value('landmark')).slice(0, 200));
  }
  return (
    <form noValidate onSubmit={onSubmit} className="mt-4 space-y-3 border-t border-line pt-4">
      {(['house', 'street', 'landmark'] as const).map((k, i) => (
        <div key={k}>
          <label htmlFor={`${id}-${k}`} className="text-sm font-bold text-ink">
            {t(`listing_f_${k}`)}
          </label>
          <input
            id={`${id}-${k}`}
            name={k}
            autoFocus={i === 0}
            maxLength={90}
            autoComplete="off"
            data-disclosure-field={id}
            aria-invalid={wrong.includes(k) ? true : undefined}
            aria-describedby={wrong.includes(k) ? `${id}-${k}-err` : undefined}
            className={portalField}
          />
          {k !== 'landmark' && wrong.includes(k) ? (
            <p id={`${id}-${k}-err`} className="mt-1 text-xs font-bold text-error">
              {t(k === 'house' ? 'listing_errHouse' : 'listing_errStreet')}
            </p>
          ) : null}
        </div>
      ))}
      <Buttons id={id} busy={busy} onCancel={onCancel} />
    </form>
  );
}

function HoursForm({
  id,
  w,
  busy,
  onSend,
  onCancel,
}: {
  id: string;
  w: Profile;
  busy: boolean;
  onSend: (hours: Profile['hours']) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('workshopTier1');
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    document.getElementById(`${id}-open`)?.focus();
  }, [id]);
  function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const hours = hoursFrom(new FormData(e.currentTarget));
    flushSync(() => {
      setInvalid(hours === null);
    });
    if (hours) onSend(hours);
    else document.getElementById(`${id}-open`)?.focus();
  }
  return (
    <form noValidate onSubmit={onSubmit} className="mt-4 space-y-3 border-t border-line pt-4">
      <WorkshopHoursFields idPrefix={id} hours={w.hours} invalid={invalid} errorId={`${id}-hours-err`} />
      {invalid ? (
        <p id={`${id}-hours-err`} role="alert" className="text-xs font-bold text-error">
          {t('listing_errHours')}
        </p>
      ) : null}
      <Buttons id={id} busy={busy} onCancel={onCancel} />
    </form>
  );
}
