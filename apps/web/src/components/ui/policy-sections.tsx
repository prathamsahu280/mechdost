'use client';

import { Phone } from 'lucide-react';
import type { PolicyIcon } from '@mechdost/shared/policy';
import { useContact } from '@/components/site/contact-provider';
import { IconTile } from './icon-tile';
import { POLICY_ICON } from './policy-icon';

export interface PolicySectionItem {
  icon: PolicyIcon;
  title: string;
  body: string;
}

/**
 * The body of every policy page (privacy, returns, delivery, workshop bookings): one card per section with a
 * line icon on a soft tile (decisions 2026-12-02 "No emoji as icons"), then the support number and the "last updated" line. Reads the admin's support number from the layout context; the copy arrives
 * translated. When the storefront reads the content API, the same sections come from `GET /v1/content/policies`.
 */
export function PolicySections({
  sections,
  help,
  updated,
  track,
}: {
  sections: readonly PolicySectionItem[];
  help: string;
  updated: string;
  /** Analytics id of the call link (`data-track`). */
  track: string;
}) {
  const contact = useContact();
  return (
    <>
      <ul className="mt-10 grid max-w-4xl gap-4">
        {sections.map((s) => (
          <li
            key={s.title}
            className="flex gap-4 rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6"
          >
            <IconTile glyph={POLICY_ICON[s.icon]} tone="slate" size="md" />
            <div>
              <h2 className="font-heading text-lg font-extrabold text-ink">{s.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">{s.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-8 flex max-w-4xl flex-wrap items-center gap-x-2 text-sm text-muted">
        {help}
        <a
          href={`tel:${contact.phoneE164}`}
          data-track={track}
          className="inline-flex min-h-11 items-center gap-2 font-bold text-ink underline-offset-4 hover:underline"
        >
          <Phone aria-hidden="true" className="size-4" />
          {contact.phone}
        </a>
      </p>
      <p className="mt-2 max-w-4xl text-xs text-muted">{updated}</p>
    </>
  );
}
