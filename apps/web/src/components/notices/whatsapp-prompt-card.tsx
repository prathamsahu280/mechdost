'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import type { WhatsAppPromptKind, WhatsAppPromptSurface } from '@mechdost/shared/whatsapp-prompt';
import { answerWhatsAppPrompt, fetchWhatsAppPrompt } from '@/lib/whatsapp-prompt-api';

const card = 'rounded-card border border-line-card bg-surface p-5 shadow-card';
const primary =
  'press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover disabled:opacity-60';
const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill disabled:opacity-60';

type Phase =
  | { step: 'checking' }
  | { step: 'ask'; kind: WhatsAppPromptKind }
  | { step: 'done'; kind: WhatsAppPromptKind }
  | { step: 'hidden' };

/**
 * The occasional "get WhatsApp updates / offers" card (founder 2026-12-20; spec 10 "WhatsApp opt-in prompts"): one calm card,
 * never a modal, on the order page and the Account page only. The API decides whether and which card (admin switch, intervals,
 * "Not now" rests, the 90-day respect for "stop notifications", delivered order for offers); this component only shows what it is
 * told and reports what the person did. Two buttons, nothing pre-ticked. It shows nothing while it checks (no layout jump: it sits
 * below the page content) and stays out of the way when the push card is already on the page (one prompt per page).
 */
export function WhatsAppPromptCard({ surface }: { surface: WhatsAppPromptSurface }) {
  const t = useTranslations('waPrompt');
  const locale = useLocale();
  const titleId = useId();
  const [phase, setPhase] = useState<Phase>({ step: 'checking' });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void fetchWhatsAppPrompt(locale, surface).then((res) => {
      if (!live) return;
      // The push card has the same slot on the Account page: one prompt per page, and it is not counted as shown.
      if (
        !res.ok ||
        !res.data.prompt ||
        document.getElementById('push-prompt-title') ||
        document.querySelector('[data-push-softask]')
      ) {
        setPhase({ step: 'hidden' });
        return;
      }
      const { kind } = res.data.prompt;
      setPhase({ step: 'ask', kind });
      void answerWhatsAppPrompt(locale, { kind, surface, action: 'shown' });
    });
    return () => {
      live = false;
    };
  }, [locale, surface]);

  if (phase.step === 'checking' || phase.step === 'hidden') return null;
  if (phase.step === 'done')
    return (
      <p role="status" className={`${card} text-sm font-bold text-ink`}>
        {phase.kind === 'offers' ? t('doneOffers') : t('doneUpdates')}
      </p>
    );

  const { kind } = phase;
  async function answer(action: 'accept' | 'dismiss') {
    setBusy(true);
    setFailed(false);
    const res = await answerWhatsAppPrompt(locale, { kind, surface, action });
    setBusy(false);
    if (!res.ok) {
      setFailed(true);
      return;
    }
    setPhase(action === 'accept' ? { step: 'done', kind } : { step: 'hidden' });
  }

  return (
    <section
      aria-labelledby={titleId}
      data-wa-prompt-card=""
      className={`${card} flex flex-wrap items-start gap-4`}
    >
      <div className="min-w-0 flex-1 basis-64">
        <h2 id={titleId} className="font-heading text-base font-extrabold text-ink">
          {kind === 'offers' ? t('offersTitle') : surface === 'order' ? t('orderTitle') : t('updatesTitle')}
        </h2>
        <p className="mt-1 text-sm text-muted">{kind === 'offers' ? t('offersBody') : t('updatesBody')}</p>
        {failed ? (
          <p role="alert" className="mt-2 text-sm font-bold text-error">
            {t('failed')}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={primary}
          disabled={busy}
          onClick={() => {
            void answer('accept');
          }}
        >
          {kind === 'offers' ? t('yesOffers') : t('turnOn')}
        </button>
        <button
          type="button"
          className={quiet}
          disabled={busy}
          onClick={() => {
            void answer('dismiss');
          }}
        >
          {t('notNow')}
        </button>
      </div>
    </section>
  );
}
