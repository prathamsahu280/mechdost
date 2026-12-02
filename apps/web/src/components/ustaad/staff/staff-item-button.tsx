'use client';

import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import type { StaffItemTarget } from '@mechdost/shared/ustaad/dto/staff-items';
import { showsStaffTools, useUstaadStaffCaps } from '@/lib/ustaad/staff';
import { btnQuiet } from '../common';

const StaffItemPanel = dynamic(() => import('./staff-panel').then((m) => m.StaffItemPanel));

/**
 * "Staff tools" on a question, answer or comment (founder 2026-12-02). Renders nothing for members (no staff caps), so
 * their screens never change and never call a staff route. For staff it expands the same panel as the post ⋯ menu in
 * place (a disclosure, never a second sheet over the comments sheet: calm UI, no stacked modals), and focus returns to
 * the button when the panel closes.
 */
export function StaffItemButton({
  targetType,
  targetId,
  onDone,
}: {
  targetType: StaffItemTarget;
  targetId: string;
  /** After a decision (the screen may reload the item). */
  onDone?: (message: string) => void;
}) {
  const t = useTranslations('ustaad.staff');
  const caps = useUstaadStaffCaps(useLocale());
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('');
  const button = useRef<HTMLButtonElement>(null);
  if (!showsStaffTools(caps)) return null;
  return (
    <div className="grid w-full gap-2" data-staff-tools>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        className={`${btnQuiet} w-fit`}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {t('open')}
      </button>
      <span role="status" className="sr-only">
        {status}
      </span>
      <div id={panelId} hidden={!open} className="rounded-xl border border-line-card p-3">
        {open ? (
          <StaffItemPanel
            targetType={targetType}
            targetId={targetId}
            onDone={(msg) => {
              setOpen(false);
              setStatus(msg);
              button.current?.focus();
              onDone?.(msg);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
