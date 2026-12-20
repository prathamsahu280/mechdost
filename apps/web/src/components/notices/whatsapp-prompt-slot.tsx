'use client';

import { lazy, Suspense } from 'react';
import type { WhatsAppPromptSurface } from '@mechdost/shared/whatsapp-prompt';

const Card = lazy(() => import('./whatsapp-prompt-card').then((m) => ({ default: m.WhatsAppPromptCard })));

/**
 * Where the WhatsApp opt-in card goes (spec 10 "WhatsApp opt-in prompts"): below the order page and the Account page content,
 * real-data mode only (the demo has no server to decide). The card's code and its API client load in their own chunk only
 * on these two pages, never on a public product or shop page (JS budget, spec 16).
 */
export function WhatsAppPromptSlot({ surface }: { surface: WhatsAppPromptSurface }) {
  if (process.env.NEXT_PUBLIC_DATA_MODE !== 'api') return null;
  return (
    <Suspense fallback={null}>
      <Card surface={surface} />
    </Suspense>
  );
}
