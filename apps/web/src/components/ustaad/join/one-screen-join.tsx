'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import {
  USTAAD_MAX_SPECIALITIES,
  USTAAD_SEGMENT_CODES,
  USTAAD_WORK_CODES,
} from '@mechdost/shared/ustaad/codes';
import type { MyMechanicApplication } from '@mechdost/shared/partners';
import type { Join } from '@mechdost/shared/ustaad/dto/members';
import { track } from '@/lib/analytics';
import {
  emptyJoinDraft,
  joinBody,
  joinErrorKey,
  oneScreenErrors,
  type JoinDraft,
  type JoinStepErrorKey,
} from '@/lib/ustaad/join';
import { Choice, Group } from './choice';

export type JoinFacts = NonNullable<NonNullable<MyMechanicApplication['application']>['join']>;

const TURNSTILE_ID = 'ustaad-one-join-turnstile';
const primary =
  'press inline-flex min-h-12 w-full items-center justify-center rounded-button bg-accent-button px-6 text-base font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus';
const input =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-base text-ink aria-[invalid=true]:border-error';

const draftOf = (f: JoinFacts): JoinDraft => ({
  ...emptyJoinDraft(),
  track: f.track,
  specialities: f.specialities,
  displayName: f.displayName,
  pincode: f.pincode,
  areaLabel: f.areaLabel,
  yearsClaimed: String(f.yearsClaimed),
  workPlace: f.workPlace,
});

/**
 * The one-screen join of an approved mechanic (founder 2026-12-26; spec 23 § 4a-quater): what we know as a short summary
 * with "Change", the one profile consent (never pre-ticked), one button. Used by `/ustaad/join` and by the sheet that
 * opens when a visitor tries to post. The API checks everything again.
 */
export function OneScreenJoin({
  facts,
  source,
  onJoined,
}: {
  facts: JoinFacts;
  source: NonNullable<Join['source']>;
  onJoined: () => void;
}) {
  const t = useTranslations('ustaad.join');
  const locale = useLocale();
  const consentId = useId();
  const [draft, setDraft] = useState(() => draftOf(facts));
  const [editing, setEditing] = useState(false);
  /** What the summary said when "Change" was tapped; null when a mistake opened the fields (then there is no way back). */
  const [before, setBefore] = useState<JoinDraft | null>(null);
  const [errors, setErrors] = useState<Partial<Record<string, JoinStepErrorKey>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // Applications from before 2026-12-26 never asked these two: ask them here, never guess.
  const askTrack = facts.track === null;
  const askPlace = facts.workPlace === null;

  const set = <K extends keyof JoinDraft>(k: K, v: JoinDraft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
  };
  const msg = (field: string) => {
    const k = errors[field];
    return k ? t(k, { max: USTAAD_MAX_SPECIALITIES }) : undefined;
  };
  const focusInvalid = () => {
    // After the messages are in the page, so a screen reader reads the field with its reason.
    window.requestAnimationFrame(() => {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] input')?.focus();
    });
  };

  async function submit() {
    if (busy) return;
    const found = oneScreenErrors(draft);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      // Track and place of work that were never asked are on screen already; anything else opens "Change".
      const shown = new Set([
        'ustaad_profile',
        ...(askTrack ? ['track'] : []),
        ...(askPlace ? ['workPlace'] : []),
      ]);
      if (Object.keys(found).some((k) => !shown.has(k))) setEditing(true);
      focusInvalid();
      return;
    }
    setBusy(true);
    let token: string;
    try {
      const { turnstileToken } = await import('@/lib/auth/turnstile');
      token = await turnstileToken(TURNSTILE_ID, locale, () => undefined);
    } catch {
      setBusy(false);
      setFormError(t('errTurnstile'));
      return;
    }
    const { submitUstaadJoin } = await import('@/lib/ustaad/join-api');
    const res = await submitUstaadJoin(locale, {
      ...joinBody(draft, { turnstileToken: token, via: 'ustaad' }),
      source,
    });
    setBusy(false);
    // Joined meanwhile in another tab: they are in, carry on.
    if (res.ok || res.code === 'USTAAD_ALREADY_MEMBER') {
      onJoined();
      return;
    }
    setFormError(t(joinErrorKey(res.code)));
  }

  /** "Change" taken back: the old values stand. The consent tick is not part of it and stays as it is now. */
  function cancelChange() {
    if (!before) return;
    setDraft((d) => ({ ...before, consents: d.consents }));
    setBefore(null);
    setErrors({});
    setEditing(false);
    window.requestAnimationFrame(() => {
      form.current?.querySelector<HTMLElement>('[data-disclosure-trigger]')?.focus();
    });
  }

  const trackGroup = (
    <Group id={`${consentId}-track`} legend={t('step_who')} error={msg('track')}>
      {(['apprentice', 'ustaad'] as const).map((v) => (
        <Choice
          key={v}
          type="radio"
          name={`${consentId}-track`}
          checked={draft.track === v}
          onChange={() => {
            set('track', v);
          }}
          title={t(`track_${v}`)}
          hint={t(`track_${v}_hint`)}
        />
      ))}
    </Group>
  );
  const placeGroup = (
    <Group id={`${consentId}-place`} legend={t('workPlace')} error={msg('workPlace')}>
      {(['shop', 'home_roadside'] as const).map((v) => (
        <Choice
          key={v}
          type="radio"
          name={`${consentId}-place`}
          checked={draft.workPlace === v}
          onChange={() => {
            set('workPlace', v);
          }}
          title={t(`workPlace_${v}`)}
        />
      ))}
    </Group>
  );
  const names = draft.specialities.map((c) => t(`spec_${c}`)).join(', ');
  return (
    <form
      ref={form}
      noValidate
      className="grid gap-4"
      data-one-screen-join
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => {
        // Escape closes the fields first; without this the sheet around the form would close with them.
        if (e.key !== 'Escape' || !editing || !before || e.nativeEvent.isComposing) return;
        e.preventDefault();
        cancelChange();
      }}
    >
      {formError ? (
        <p role="alert" className="rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning">
          {formError}
        </p>
      ) : null}
      {editing ? (
        <div className="grid gap-4">
          {(
            [
              ['displayName', 'name', 60, 'text'],
              ['pincode', 'pincode', 6, 'numeric'],
              ['areaLabel', 'area', 80, 'text'],
              ['yearsClaimed', 'years', 2, 'numeric'],
            ] as const
          ).map(([field, label, max, mode]) => (
            <label key={field} className="text-sm font-bold text-ink">
              {t(label)}
              <input
                name={field}
                value={draft[field]}
                maxLength={max}
                inputMode={mode}
                aria-invalid={errors[field] ? true : undefined}
                aria-describedby={errors[field] ? `${consentId}-${field}` : undefined}
                onChange={(e) => {
                  set(field, e.target.value);
                }}
                className={input}
              />
              {errors[field] ? (
                <span id={`${consentId}-${field}`} className="mt-1 block text-error">
                  {msg(field)}
                </span>
              ) : null}
            </label>
          ))}
          {trackGroup}
          {placeGroup}
          <Group id={`${consentId}-work`} legend={t('step_work')} error={msg('specialities')}>
            <div className="grid grid-cols-2 gap-2">
              {[...USTAAD_SEGMENT_CODES, ...USTAAD_WORK_CODES].map((code) => (
                <Choice
                  key={code}
                  type="checkbox"
                  name={`${consentId}-work`}
                  checked={draft.specialities.includes(code)}
                  disabled={
                    !draft.specialities.includes(code) && draft.specialities.length >= USTAAD_MAX_SPECIALITIES
                  }
                  onChange={() => {
                    set(
                      'specialities',
                      draft.specialities.includes(code)
                        ? draft.specialities.filter((c) => c !== code)
                        : [...draft.specialities, code],
                    );
                  }}
                  title={t(`spec_${code}`)}
                />
              ))}
            </div>
          </Group>
          {before ? (
            <button
              type="button"
              data-panel-cancel="ustaad-one-join"
              className="press inline-flex min-h-11 items-center justify-self-start rounded-button px-3 text-sm font-bold text-link underline underline-offset-2 focus-visible:outline-3 focus-visible:outline-focus"
              onClick={cancelChange}
            >
              {t('cancel')}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex items-start justify-between gap-3 rounded-card border border-line-card bg-surface-alt p-4">
          <p className="min-w-0 text-sm leading-relaxed text-ink">
            <strong className="block text-base" data-user-content>
              {draft.displayName}
            </strong>
            {[
              askTrack || !draft.track ? null : t(`track_${draft.track}`),
              askPlace || !draft.workPlace ? null : t(`workPlace_${draft.workPlace}`),
            ]
              .filter(Boolean)
              .join(' · ')}
            <span className="block">
              <span data-user-content>{draft.areaLabel}</span> · {draft.pincode}
            </span>
            <span className="block">{t('oneYears', { n: Number(draft.yearsClaimed) })}</span>
            <span className="block text-ink-muted">{names}</span>
          </p>
          <button
            type="button"
            data-disclosure-trigger="ustaad-one-join"
            className="press inline-flex min-h-11 shrink-0 items-center rounded-button px-3 text-sm font-bold text-link underline underline-offset-2 focus-visible:outline-3 focus-visible:outline-focus"
            onClick={() => {
              setBefore(draft);
              setEditing(true);
              // The button goes away: the keyboard moves on to the first field.
              window.requestAnimationFrame(() => {
                form.current?.querySelector<HTMLInputElement>('input[name="displayName"]')?.focus();
              });
              track('click', { id: 'ustaad_one_join_change', path: window.location.pathname });
            }}
          >
            {t('change')}
          </button>
        </div>
      )}
      {!editing && askTrack ? trackGroup : null}
      {!editing && askPlace ? placeGroup : null}
      <div>
        <label className="flex min-h-11 items-start gap-3 text-sm text-ink">
          <input
            type="checkbox"
            checked={draft.consents.ustaad_profile}
            aria-invalid={errors.ustaad_profile ? true : undefined}
            aria-describedby={errors.ustaad_profile ? `${consentId}-consent` : undefined}
            onChange={(e) => {
              set('consents', { ...draft.consents, ustaad_profile: e.target.checked });
            }}
            className="mt-0.5 size-6 shrink-0 accent-[var(--color-accent-button)]"
          />
          <span>{t('consent_ustaad_profile')}</span>
        </label>
        {errors.ustaad_profile ? (
          <p id={`${consentId}-consent`} className="mt-1 text-sm font-bold text-error">
            {msg('ustaad_profile')}
          </p>
        ) : null}
      </div>
      <div id={TURNSTILE_ID} />
      {/* Not `disabled` while busy: a disabled button drops the keyboard focus. */}
      <button type="submit" aria-disabled={busy} className={primary}>
        {busy ? t('submitting') : t('enter')}
      </button>
    </form>
  );
}
