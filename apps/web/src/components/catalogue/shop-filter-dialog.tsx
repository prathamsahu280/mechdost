'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { track } from '@/lib/analytics';
import { useKeyboardLift } from '@/lib/use-keyboard-lift';

export interface ShopFilterDialogProps {
  basePath: string;
  title: string;
  closeLabel: string;
  showLabel: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * The shop's filter sheet (founder 2026-12-21): one native `<dialog>` that is a bottom sheet on phones and a dialog on
 * computers (focus is trapped; Esc, a tap outside and the close button all close it). The fields are server-rendered and
 * passed in as `children`; this file builds the shareable URL from the form and navigates softly (no reload, no jump to
 * the top). Loaded on first use by `ShopFilterSheet`.
 */
export default function ShopFilterDialog({
  basePath,
  title,
  closeLabel,
  showLabel,
  onClose,
  children,
}: ShopFilterDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const titleId = useId();
  // The price fields open the phone keyboard: lift the sheet by its height and keep it inside the visible area.
  useKeyboardLift(ref, '--f-kb', '--f-vvh');
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="m-0 mt-auto mb-[var(--f-kb,0px)] max-h-[min(92%,var(--f-vvh,100%))] w-full max-w-none overflow-auto rounded-t-[18px] border border-line bg-surface p-[18px] pb-[22px] text-ink backdrop:bg-[#0a142499] md:m-auto md:max-w-[560px] md:rounded-[18px] md:p-[22px]"
    >
      <form
        action={basePath}
        method="get"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const params = new URLSearchParams();
          const brands = data.getAll('brand').map(String);
          for (const [key, raw] of data) {
            const value = typeof raw === 'string' ? raw.trim() : '';
            if (value === '' || key === 'brand') continue;
            params.set(key, value);
          }
          if (brands.length > 0) params.set('brand', brands.join(','));
          track('filter_applied', {
            surface: 'shop',
            brands: Math.min(brands.length, 12),
            price: params.has('min') || params.has('max'),
            stock: params.get('stock') === '1',
          });
          ref.current?.close();
          const qs = params.toString();
          router.push(qs ? `${basePath}?${qs}` : basePath, { scroll: false });
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-heading text-lg font-extrabold">
            {title}
          </h2>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label={closeLabel}
            className="press -mr-2 grid size-11 place-items-center rounded-button text-ink"
          >
            <X aria-hidden="true" className="size-5 shrink-0" />
          </button>
        </div>
        {children}
        <button
          type="submit"
          className="press mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover"
        >
          {showLabel}
        </button>
      </form>
    </dialog>
  );
}
