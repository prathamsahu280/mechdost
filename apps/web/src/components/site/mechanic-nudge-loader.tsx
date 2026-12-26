'use client';

import { useEffect, useState, type ComponentType } from 'react';
import type { MechanicFormPopupLabels } from './mechanic-form-popup';

interface PopupProps {
  labels: MechanicFormPopupLabels;
  locale: string;
}

/**
 * Loads the mechanic form pop-up (spec 23 § 4a-sexies) as its own chunk, only on a browser that is signed in: nothing of
 * it, nor its API call, is in any page's first load (JS budget, spec 16). The API decides whether it shows at all.
 */
export function MechanicNudgeLoader(props: PopupProps) {
  const [Popup, setPopup] = useState<ComponentType<PopupProps> | null>(null);
  useEffect(() => {
    // After the page has settled; the soft-ask and cards that came first stay the only prompt.
    const id = window.setTimeout(() => {
      // The hint cookie only saves a request: the API is the check (`lib/signed-in-hint.ts`).
      if (!document.cookie.split('; ').includes('md-signed-in=1')) return;
      import('./mechanic-form-popup').then(
        (m) => {
          setPopup(() => m.MechanicFormPopup);
        },
        () => undefined,
      );
    }, 2500);
    return () => {
      window.clearTimeout(id);
    };
  }, []);
  return Popup ? <Popup {...props} /> : null;
}
