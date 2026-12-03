'use client';

import { ArrowUpRight, BadgeCheck, CircleCheck, Clock } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useSession } from '@/demo/session-state';
import { useHydrated } from '@/demo/cart-store';
import { AUTH_MODE } from '@/lib/auth/mode';
import { DATA_MODE } from '@/lib/data-mode';
import { localePath } from '@/lib/locale-path';
import {
  applicationStatus,
  PARTNER_PORTAL,
  partnerKindsOf,
  partnerSpace,
  type ApplicationStatus,
  type ApplyKind,
  writePartnerHint,
} from '@/lib/partner-space';

/** The `home.partnerSpace` messages, passed from the server so no i18n runtime ships with this island. */
export type PartnerSpaceCopy = Readonly<Record<string, string>>;

const primary =
  'press inline-flex min-h-11 items-center justify-center gap-2 rounded-button bg-accent-button px-5 text-sm font-bold text-white transition-colors duration-200 hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
const secondary =
  'press inline-flex min-h-11 items-center justify-center gap-2 rounded-button border border-line bg-surface px-5 text-sm font-bold text-ink transition-colors duration-200 hover:bg-pill focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
const quietLink =
  'inline-flex min-h-11 items-center gap-2 rounded-button text-muted hover:text-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

type Applications = Partial<Record<ApplyKind, ApplicationStatus>>;

/**
 * The person's own open applications of the kinds the API answers by account (mechanic, delivery partner). Asked
 * only for a partner who does not hold that kind yet, only on real sign-in; the API scopes both reads to the caller.
 * Seller and workshop applications are guest forms looked up by reference, so they are not known here.
 */
async function loadApplications(locale: string, ask: readonly ApplyKind[]): Promise<Applications> {
  const out: Applications = {};
  const jobs: Promise<void>[] = [];
  if (ask.includes('mechanic'))
    jobs.push(
      import('@/lib/mechanic-application-api')
        .then((m) => m.myMechanicApplication(locale))
        .then((r) => {
          const s = r.ok ? applicationStatus(r.data.application?.status) : null;
          if (s) out.mechanic = s;
        }),
    );
  if (ask.includes('delivery_agent'))
    jobs.push(
      Promise.all([import('@/lib/admin-api'), import('@mechdost/shared/delivery/api')])
        .then(([{ adminApi }, { MyAgentApplications }]) =>
          adminApi(locale, '/me/delivery-agent-applications', MyAgentApplications),
        )
        .then((r) => {
          if (!r.ok) return;
          // Newest first from the API; an open one wins over an older decided one.
          const states = r.data.applications.map((a) => applicationStatus(a.status));
          const s = states.includes('review') ? 'review' : (states.find((x) => x !== null) ?? null);
          if (s) out.delivery_agent = s;
        }),
    );
  await Promise.allSettled(jobs);
  return out;
}

/**
 * "Your partner space" (founder 2026-12-01): what a signed-in partner sees where everyone else gets the "Become a
 * partner" pitch. Greeting by name, the partner roles they hold, one dashboard button per role (the main one
 * primary), the status of an open application of another kind, and quiet "Also …? Apply" links for the rest.
 *
 * The page stays static: the pre-paint partner hint (`html[data-partner]`) hides the pitch and shows this slot before
 * first paint, and the slot holds its height while the session is read, so nothing jumps. Presentation only: every
 * portal checks the account's grants.
 */
export function PartnerSpace({
  copy,
  locale,
  surface,
  heading = 'h2',
}: {
  copy: PartnerSpaceCopy;
  locale: string;
  /** Prefix of the click ids (`home`, `partners`). */
  surface: string;
  /** `h1` where the block is the page's main heading. */
  heading?: 'h1' | 'h2';
}) {
  const hydrated = useHydrated();
  const session = useSession();
  const kinds = useMemo(() => partnerKindsOf(session), [session]);
  const [applications, setApplications] = useState<Applications>({});

  const first = partnerSpace({ hydrated, kinds });
  const ask =
    first.variant === 'space'
      ? first.alsoApply.filter((k) => k === 'mechanic' || k === 'delivery_agent')
      : [];
  const askKey = ask.join(',');

  useEffect(() => {
    if (askKey === '' || DATA_MODE !== 'api' || AUTH_MODE !== 'firebase') return;
    let live = true;
    void loadApplications(locale, askKey.split(',') as ApplyKind[]).then((found) => {
      if (live) setApplications(found);
    });
    return () => {
      live = false;
    };
  }, [askKey, locale]);

  const state = partnerSpace({ hydrated, kinds, applications });

  // A stale hint (signed out or roles changed in another tab) must not leave the pitch hidden with nothing in its
  // place: the page would lose its heading. Clearing the hint shows the pitch again.
  useEffect(() => {
    if (state.variant === 'pitch' && document.documentElement.hasAttribute('data-partner'))
      writePartnerHint([]);
  }, [state.variant]);
  const titleId = `${surface}-partner-space-title`;

  // Holds the block's place until the session is known (CLS); only visible when the hint says "partner".
  if (state.variant === 'checking')
    return <div aria-hidden="true" className="skeleton min-h-[248px] rounded-hero tab:min-h-[216px]" />;
  if (state.variant === 'pitch') return null;

  const name = session?.name.trim() ?? '';
  // Never let a non-string value (precompiled message) take the page down: fall back to the key.
  const t = (key: string): string => {
    const v: unknown = copy[key];
    return typeof v === 'string' ? v : key;
  };
  const Heading = heading;

  return (
    <section
      aria-labelledby={titleId}
      data-partner-space=""
      className="rounded-hero border border-line-card bg-surface p-6 shadow-card tab:p-8"
    >
      <div className="flex flex-col gap-6 nav:flex-row nav:items-center nav:justify-between">
        <div className="min-w-0">
          <p className="eyebrow text-muted">{t('eyebrow')}</p>
          <Heading
            id={titleId}
            className="mt-2 font-heading text-2xl font-extrabold tracking-[-0.02em] text-balance break-words text-ink tab:text-3xl"
          >
            {name ? t('title').replace('{name}', name) : t('titleNoName')}
          </Heading>
          <p className="mt-2 max-w-xl text-muted">{t('body')}</p>
          <ul role="list" aria-label={t('rolesLabel')} className="mt-4 flex flex-wrap gap-2">
            {state.kinds.map((kind) => (
              <li
                key={kind}
                className="inline-flex items-center gap-2 rounded-pill bg-accent-soft px-3 py-1 text-sm font-bold text-accent-soft-text"
              >
                <BadgeCheck aria-hidden="true" className="size-4 shrink-0" />
                {t(`role_${kind}`)}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-2 tab:flex-row tab:flex-wrap nav:max-w-md nav:shrink-0 nav:justify-end">
          {state.kinds.map((kind, i) => (
            <Link
              key={kind}
              href={localePath(PARTNER_PORTAL[kind], locale)}
              data-track={`${surface}_partner_space_open_${kind}`}
              className={i === 0 ? primary : secondary}
            >
              <span>{t(`open_${kind}`)}</span>
              <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
            </Link>
          ))}
        </div>
      </div>

      {state.pending.length > 0 ? (
        <ul role="list" className="mt-6 space-y-2 border-t border-line pt-4">
          {state.pending.map(({ kind, status }) => (
            <li key={kind} className="flex items-start gap-2 text-sm text-ink">
              {status === 'review' ? (
                <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted" />
              ) : (
                <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
              )}
              {t(`${status === 'review' ? 'review' : 'approved'}_${kind}`)}
            </li>
          ))}
        </ul>
      ) : null}

      {state.alsoApply.length > 0 ? (
        <div className={state.pending.length > 0 ? 'mt-3' : 'mt-6 border-t border-line pt-3'}>
          <ul role="list" aria-label={t('moreLabel')} className="flex flex-wrap gap-x-6 text-sm">
            {state.alsoApply.map((kind) => (
              <li key={kind}>
                {/* The question is part of the link, so each "Apply" says what it applies for (WCAG 2.4.4). */}
                <Link
                  href={localePath(`/partners/apply/${kind}`, locale)}
                  data-track={`${surface}_partner_space_apply_${kind}`}
                  className={quietLink}
                >
                  <span>{t(`also_${kind}`)}</span>
                  <span className="font-bold text-ink underline underline-offset-4">{t('apply')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
