import { getLocale, getMessages } from 'next-intl/server';
import { PushSoftAskSlot } from './push-softask-slot';

/**
 * The general (engagement) moment of the notification soft-ask on a browse page (home, shop, product, workshops; spec 10, founder
 * 2026-12-21). A server component: in a build without the push keys it renders nothing and sends nothing. The sheet's text goes
 * to it as plain props (no client message provider on these pages: it would add its code to the home page, at the JS budget).
 */
export async function PushSoftAskGeneral() {
  if (
    process.env.NEXT_PUBLIC_AUTH_MODE !== 'firebase' ||
    !process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ||
    !process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
  )
    return null;
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  return (
    <PushSoftAskSlot
      moment="general"
      labels={(messages as { softAsk: Record<string, string> }).softAsk}
      locale={locale}
    />
  );
}
