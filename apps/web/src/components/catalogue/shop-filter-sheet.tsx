'use client';

import { SlidersHorizontal } from 'lucide-react';
import { useState, type ComponentType } from 'react';
import type { ShopFilterDialogProps } from './shop-filter-dialog';

/**
 * The "Filters" button of the shop (founder 2026-12-21). It is only a button until it is pressed: the dialog (form
 * handling, soft navigation, analytics) is a separate chunk fetched on the first press, or a moment earlier when the
 * pointer or focus reaches the button (spec 16 budget: /shop is at the 180 KB line). The fields are server-rendered and
 * passed through as `children`.
 */
export function ShopFilterSheet({
  openLabel,
  ...rest
}: Omit<ShopFilterDialogProps, 'onClose'> & { openLabel: string }) {
  const [Dialog, setDialog] = useState<ComponentType<ShopFilterDialogProps> | null>(null);
  const [open, setOpen] = useState(false);
  const load = () =>
    void import('./shop-filter-dialog').then((m) => {
      setDialog(() => m.default);
    });
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        data-track="shop_filters_open"
        onPointerEnter={load}
        onFocus={load}
        onClick={() => {
          load();
          setOpen(true);
        }}
        className="press inline-flex min-h-11 items-center gap-2 rounded-pill border border-line-card bg-surface px-4 text-[13px] font-bold whitespace-nowrap text-ink hover:bg-pill"
      >
        <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0" />
        {openLabel}
      </button>
      {open && Dialog ? (
        <Dialog
          {...rest}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
