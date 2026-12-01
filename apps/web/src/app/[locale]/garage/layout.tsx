import type { Metadata } from 'next';
import { Bricolage_Grotesque, Inter } from 'next/font/google';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ClientMessages } from '@/components/ui/client-messages';
import type { Locale } from '@/i18n/routing';
import './garage.css';

// The garage page's own two fonts (founder 2026-11-29, "go with our design": Bricolage Grotesque for headings, Inter
// for text). Loaded for this route only; Devanagari comes from the site's root font.
const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['500', '700', '800'],
  variable: '--font-bricolage',
});
const inter = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-inter' });

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'garage' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

/**
 * My Garage is its own full-screen place (founder 2026-11-29): no site header, announcement strip, footer or bottom
 * tab bar (the name-free marker below hides them in the server HTML, so nothing shifts after hydration), and it is
 * not an account section. Its message bundles are listed here (the vehicle forms in "Add or edit vehicles" need the
 * account words; the lazy account module they live in also names the home-service, devices and privacy words).
 */
export default function GarageLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`garage-root ${bricolage.variable} ${inter.variable}`}>
      <span data-garage-shell hidden />
      <ClientMessages
        namespaces={[
          'garage',
          'garageAi',
          'vehiclePicker',
          // The AI tools in the Ask area (quote check, photo check, paper read; decision 2026-11-29).
          'garageAiTools',
          'account',
          'accountApi',
          'auth',
          'homeService',
          'devices',
          'privacy',
          'language',
        ]}
      >
        {children}
      </ClientMessages>
    </div>
  );
}
