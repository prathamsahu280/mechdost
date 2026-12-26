'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { useAdminPanels } from '@/lib/use-admin-permissions';
import { AdminGarageFlags } from './admin-garage-flags';
import { AdminGarageOdometer } from './admin-garage-odometer';
import { AdminGaragePhotos } from './admin-garage-photos';
import { AdminGarageParts } from './admin-garage-parts';
import { AdminGaragePapers } from './admin-garage-papers';
import { GARAGE_TABS } from './admin-ia/section-parts';
import { SectionTabs } from './admin-ia/header-tabs';
import { useTabParam } from './admin-ia/sub-sections';

/**
 * Admin → Customers' vehicles (spec 08, spec 01, 2026-11-29): five tabs (Owner photos since 2026-12-08), each with its
 * address (`?tab=`). The review queues need `garage:review` (super admin, operations manager, support agent), the parts
 * catalogue and the paper reminder days `garage:manage` (super admin, catalogue manager): the rows `garage` of the
 * shared access table. A person sees the tabs they can use. Every
 * decision is announced in one polite status line that takes focus, since the row that held the action leaves the list.
 */
export function AdminGarageApi() {
  const t = useTranslations('adminGarage');
  const panels = useAdminPanels('garage');
  const tabs = GARAGE_TABS.filter((k) => panels.includes(k));
  const [tab, setTab] = useTabParam(tabs);
  const [notice, setNotice] = useState('');
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (notice) status.current?.focus();
  }, [notice]);
  // Another tab, by a click or by the address (the search): the message of the tab before goes.
  useEffect(() => {
    setNotice('');
  }, [tab]);
  const announce = (text: string) => {
    setNotice('');
    window.setTimeout(() => {
      setNotice(text);
    }, 0);
  };

  return (
    <div className="space-y-4">
      <SectionTabs
        label={t('tabs_label')}
        items={tabs.map((id) => ({ id, label: t(`tab_${id}`), track: `admin_garage_tab_${id}` }))}
        active={tab}
        onSelect={setTab}
      />
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className="text-sm font-bold text-ink outline-none empty:absolute focus-visible:outline-3 focus-visible:outline-focus"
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
