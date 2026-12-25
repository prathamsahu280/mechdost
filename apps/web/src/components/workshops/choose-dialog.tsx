'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { track } from '@/lib/analytics';
import { useSessionEnded } from '@/lib/auth/session-ended-flag';
import { clearChooseDraft, readChooseDraft, saveChooseDraft } from '@/lib/choose-draft';
import { useKeyboardLift } from '@/lib/use-keyboard-lift';
import { chooseEntry, closeChoose, type ChooseEntry } from '@/lib/workshop-choose';
import { PRIMARY_SHINE } from '../ui/button-link';
import { KindTile } from '../ui/kind-tile';
import { LocalLink } from '../ui/local-link';
import { BookingFormApi } from './booking-form-api';

const NEXT = ['choose_next1', 'choose_next2', 'choose_next3'] as const;

/**
 * "Let MechDost choose" as a pop-up (spec 06, founder 2026-12-25: "make it a pop up … opening a new form below looks
 * bland"): one native `<dialog>`, a bottom sheet on phones and centred from 760 px, with the fields scrolling between a fixed
 * title and a fixed button. The address decides whether it is open (`lib/workshop-choose.ts`). It stays mounted once it was
 * opened, so closing it by mistake loses nothing; the draft covers another page and the sign-in. The outcome shows here.
 */
export default function ChooseDialog({
  owner,
  open,
  describe,
  pincode,
  origin,
  vehicleType,
  concern,
}: {
  /** The signed-in account's id: the draft is kept for them only. */
  owner: string | null;
  open: boolean;
  /** "Not sure what is wrong?" opened it: the title says so. */
  describe: boolean;
  pincode: string;
  origin: { lat: number; lng: number } | null;
  vehicleType: VehicleType | undefined;
  concern: string;
}) {
  const t = useTranslations('workshop');
  const sv = useTranslations('serviceGrid');
  const titleId = useId();
  const leadId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** The button that opened it; null while it is closed. */
  const entry = useRef<ChooseEntry | null>(null);
  const pressedOutside = useRef(false);
  const [draft] = useState(() => readChooseDraft(owner));
  const sessionEnded = useSessionEnded() && owner === null;
  const [form, setForm] = useState(0);
  const [sent, setSent] = useState<string | null>(null);
  useKeyboardLift(dialog, '--c-kb', '--c-vvh');

  function left(how: 'button' | 'esc' | 'backdrop' | 'back') {
    if (entry.current === null) return;
    track('workshop_choose_closed', { entry: entry.current, how, sent: sent !== null });
    entry.current = null;
    dialog.current?.close(); // at once; the browser gives the focus back to the button
    // Opened by its address there was no button: the page's own offer then.
    if (document.activeElement === document.body)
      document
        .querySelector<HTMLElement>(
          '[data-track="finder_let_mechdost_choose"], [data-track="finder_empty_let_mechdost_choose"]',
        )
        ?.focus({ preventScroll: true });
    if (how !== 'back') closeChoose();
    if (sent === null) return;
    setSent(null);
    setForm((n) => n + 1);
  }
  const leftRef = useRef(left);
  leftRef.current = left;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!open) {
      leftRef.current('back');
      return;
    }
    if (!d.open) d.showModal();
    // The title first: it says what this is, no keyboard jumps up, and nothing is pressed by a stray Enter.
    title.current?.focus();
    entry.current = chooseEntry(window.history.state);
    track('workshop_choose_opened', { entry: entry.current });
  }, [open]);
  useEffect(() => {
    if (sent !== null) title.current?.focus();
  }, [sent]);

  const submitted = (result: 'sent' | 'invalid' | 'sign_in' | 'verify' | 'refused') => {
    track('workshop_choose_submitted', { entry: entry.current ?? 'link', result });
  };

  return (
    <dialog
      ref={dialog}
      data-choose-dialog
      aria-labelledby={titleId}
      aria-describedby={leadId}
      onCancel={(e) => {
        e.preventDefault();
        left('esc');
      }}
      onClose={() => {
        left('esc'); // the browser may close it without asking (a second Esc)
      }}
      onPointerDown={(e) => {
        pressedOutside.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        // Not when a text selection that began in a field ends outside.
        if (e.target === e.currentTarget && pressedOutside.current) left('backdrop');
      }}
      className="softask-sheet choose-sheet m-0 mt-auto mb-[var(--c-kb,0px)] max-h-[min(94dvh,var(--c-vvh,100dvh))] w-full max-w-none flex-col rounded-t-hero border border-line bg-surface p-0 text-ink shadow-dialog backdrop:bg-[#0a142499] open:flex tab:bottom-[var(--c-kb,0px)] tab:m-auto tab:max-h-[min(calc(100dvh-32px),calc(var(--c-vvh,100dvh)-16px))] tab:max-w-[640px] tab:rounded-dialog"
    >
      <div className="flex shrink-0 items-center gap-4 px-5 pt-5 pb-3 tab:px-7 tab:pt-6">
        <KindTile kind="workshop" size="md" />
        <h2
          id={titleId}
          ref={title}
          tabIndex={-1}
          data-dialog-title
          className="min-w-0 flex-1 font-heading text-xl font-extrabold break-words text-ink"
        >
          {sent !== null ? t('choose_sentTitle') : describe ? sv('notSureCta') : t('api_chooseTitle')}
        </h2>
        <button
          type="button"
          aria-label={sv('close')}
          onClick={() => {
            left('button');
          }}
          className="press grid size-11 shrink-0 place-items-center rounded-full bg-pill text-ink hover:bg-line-card"
        >
          <X aria-hidden="true" className="size-5 shrink-0" />
        </button>
      </div>
      {sent !== null ? (
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pt-1 pb-[max(24px,env(safe-area-inset-bottom))] tab:px-7 tab:pb-7">
          <p id={leadId} className="text-[15px] text-pretty text-muted">
            {t('choose_sentBody', { code: sent })}
          </p>
          <ol className="mt-5 grid gap-4">
            {NEXT.map((key, i) => (
              <li key={key} className="flex items-start gap-3 text-[15px] text-ink">
                <span
                  aria-hidden="true"
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-extrabold text-accent-soft-text"
                >
                  {i + 1}
                </span>
                <span className="min-w-0 pt-0.5">{t(key)}</span>
              </li>
            ))}
          </ol>
          {/* Replaces the pop-up's own history entry: Back from the request returns to the workshops, not to an empty form. */}
          <LocalLink
            href={`/service/${sent}`}
            query={{ new: '1' }}
            replace
            data-track="workshop_choose_see_request"
            className={`${PRIMARY_SHINE} mt-7 w-full`}
          >
            {t('choose_see')}
          </LocalLink>
        </div>
      ) : (
        <BookingFormApi
          key={form}
          workshop={null}
          pincode={pincode}
          origin={origin}
          defaultConcern={concern}
          defaultVehicleType={vehicleType}
          panel={{
            intro: (
              <p id={leadId} className="text-[15px] text-pretty text-muted">
                {t('choose_lead')}
              </p>
            ),
            draft: form === 0 ? draft : null,
            sessionEnded,
            onDraft: (d) => {
              saveChooseDraft(owner, d);
            },
            onSent: (code) => {
              clearChooseDraft();
              submitted('sent');
              setSent(code);
            },
            onStopped: submitted,
          }}
        />
      )}
    </dialog>
  );
}
