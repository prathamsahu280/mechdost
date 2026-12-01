import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { localePath } from '@/lib/locale-path';
import { BACK_PARENTS, type BackParent } from '@/lib/ustaad/back-parents';

/** One class constant: at least 44 px tall (min-h-12), visible focus ring, same look as "Back to messages". */
const BACK_CLASS =
  'press inline-flex min-h-12 items-center gap-2 justify-self-start rounded-full pr-4 text-[15px] font-bold text-ink hover:text-accent-soft-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

/**
 * "Back to Me" above a network sub-page's heading (founder 2026-12-01: "no back button to directly go back").
 * A real link to the parent page (not `history.back`), so a deep link or a shared address still has a way back.
 * Server component: the label comes from `ustaad.back` (en + hi), the address from the parent table.
 */
export async function PageBackLink({
  to,
  page,
  framed = true,
}: {
  to: BackParent;
  page: string;
  /** Default: the link brings the same centred column as the screen below it. `false`: the page already has one. */
  framed?: boolean;
}) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('ustaad.back')]);
  const link = (
    <Link
      href={localePath(BACK_PARENTS[to], locale)}
      className={BACK_CLASS}
      data-track={`ustaad_back_${page}`}
      data-back-link
    >
      <ArrowLeft aria-hidden="true" className="size-5" />
      {t(to)}
    </Link>
  );
  return framed ? <div className="mx-auto mb-3 grid max-w-2xl">{link}</div> : link;
}
