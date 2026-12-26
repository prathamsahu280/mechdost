'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A bottom sheet on phones, a centred card from 1024 px, on one native `<dialog>` (focus trap; Esc closes; focus goes to
 * the element marked `data-sheet-title` and back to the opener). The motion is the soft-ask's, off under reduced motion.
 */
export function BottomSheet({
  labelledBy,
  onClose,
  className = '',
  children,
}: {
  labelledBy: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const opener = document.activeElement;
    if (!d.open) d.showModal();
    d.querySelector<HTMLElement>('[data-sheet-title]')?.focus();
    return () => {
      if (d.open) d.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`softask-sheet m-0 mt-auto max-h-[92%] w-full max-w-none overflow-auto overscroll-contain rounded-t-[18px] border border-line bg-surface p-0 text-ink backdrop:bg-[#0a142499] lg:m-auto lg:max-w-[440px] lg:rounded-[18px] ${className}`}
    >
      {children}
    </dialog>
  );
}
