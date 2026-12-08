'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { useAdminPermissions } from '@/lib/use-admin-permissions';
import { AdminGarageFlags } from './admin-garage-flags';
import { AdminGarageOdometer } from './admin-garage-odometer';
import { AdminGaragePhotos } from './admin-garage-photos';
import { AdminGarageParts } from './admin-garage-parts';
import { AdminGaragePapers } from './admin-garage-papers';
import { portalPrimary, portalQuiet } from './portal-styles';

type Tab = 'flags' | 'odometer' | 'photos' | 'parts' | 'papers';
/** The permission each tab needs (the API checks it on every call; this only hides what would be refused). */
const TAB_PERMISSION: Record<Tab, string> = {
  flags: 'garage:review',
  odometer: 'garage:review',
  photos: 'garage:review',
  parts: 'garage:manage',
  papers: 'garage:manage',
};
const TABS: readonly Tab[] = ['flags', 'odometer', 'photos', 'parts', 'papers'];

/**
 * Admin → My Garage (spec 08, spec 01, 2026-11-29): five tabs (Owner photos since 2026-12-08). The two review queues (owner flags, suspect odometer
 * readings) need `garage:review` (super admin, operations manager, support agent); the parts catalogue and the paper
 * reminder days need `garage:manage` (super admin, catalogue manager). A person sees the tabs they can use. Every
 * decision is announced in one polite status line that takes focus, since the row that held the action leaves the list.
 */
export function AdminGarageApi() {
  const t = useTranslations('adminGarage');
  const permissions = useAdminPermissions();
  const tabs = TABS.filter((k) => permissions === null || permissions.includes(TAB_PERMISSION[k]));
  const [chosen, setChosen] = useState<Tab>('flags');
  const tab = tabs.includes(chosen) ? chosen : (tabs[0] ?? 'flags');
  const [notice, setNotice] = useState('');
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (notice) status.current?.focus();
  }, [notice]);
  const announce = (text: string) => {
    setNotice('');
    window.setTimeout(() => {
      setNotice(text);
    }, 0);
  };

  return (
    <div className="space-y-4">
      <div role="group" aria-label={t('tabs_label')} className="flex flex-wrap gap-2">
        {tabs.map((k) => (
          <button
            key={k}
            type="button"
            data-track={`admin_garage_tab_${k}`}
            aria-pressed={tab === k}
            onClick={() => {
              setNotice('');
              setChosen(k);
            }}
            className={tab === k ? portalPrimary : portalQuiet}
          >
            {t(`tab_${k}`)}
          </button>
        ))}
      </div>
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className="min-h-5 text-sm font-bold text-ink outline-none focus-visible:outline-3 focus-visible:outline-focus"
      >
        {notice}
      </p>
      {tab === 'flags' ? <AdminGarageFlags onNotice={announce} /> : null}
      {tab === 'odometer' ? <AdminGarageOdometer onNotice={announce} /> : null}
      {tab === 'photos' ? <AdminGaragePhotos onNotice={announce} /> : null}
      {tab === 'parts' ? <AdminGarageParts onNotice={announce} /> : null}
      {tab === 'papers' ? <AdminGaragePapers onNotice={announce} /> : null}
    </div>
  );
}
