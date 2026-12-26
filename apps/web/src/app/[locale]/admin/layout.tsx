import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { AdminFrame } from '@/components/portal/admin-console';
import { AdminGate } from '@/components/portal/admin-gate';
import { NotFoundView } from '@/components/site/not-found-view';
import { ClientMessages } from '@/components/ui/client-messages';
import { guardAdminPage } from '@/lib/admin-guard';
import { PortalSignOut } from '@/components/portal/portal-guard';
import { Container, Eyebrow } from '@/components/ui/page-intro';

/**
 * Admin console frame (spec 08), shared by `/admin` and `/admin/[section]`. A layout stays mounted when the admin
 * clicks a side-bar link, so the heading, the message bundles, the guard and the side bar are not rebuilt and the
 * page does not feel reloaded (user rule 2026-11-16, decisions.md "No page may feel like a reload"). Sections are
 * pages (`admin-section.tsx`).
 *
 * Founder 2026-12-22: without the staff hint this is the site's 404, and with it nothing names the console until the
 * browser's session is known to be staff (`AdminGate`).
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  await guardAdminPage();
  const t = await getTranslations('portal');
  const nf = await getTranslations('pages.notFound');
  const pending = (
    <Container className="admin-frame py-10 tab:py-14">
      <div className="skeleton h-96 rounded-card" aria-hidden="true" />
    </Container>
  );
  return (
    <AdminGate notFound={<NotFoundView />} notFoundTitle={nf('title')} pending={pending}>
      <Container className="admin-frame py-10 tab:py-14">
        <div>
          <ClientMessages
            namespaces={[
              'portal',
              // Admin → Services → Service types (the workshop service list, 2026-12-20).
              'adminServiceTypes',
              // The admin shell (side tree, header, palette) and the brand logo in its top bar.
              'common',
              'adminShell',
              'vehiclePicker',
              'adminVehicles',
              // Admin → Workshops analytics renders the partner kit (bullet bars, updated line; 2026-11-28).
              'partnerKit',
              'roadside',
              // Admin → Delivery (spec 24) and the delivery timeline on order details.
              'deliveryAdmin',
              'deliveryApply',
              'delivery',
              // Admin → Applications → trade accounts and fleet enquiries (audience entry design 2026-11-22).
              'business',
              'account',
              'auth',
              'order',
              'request',
              'quote',
              'apply',
              // Admin → Applications → a mechanic's selected skills show as the network's own chips (2026-12-01).
              'ustaad.join',
              'categories',
              'support',
              // Admin → Catalogue: vehicle type labels and specification names/values (plan 2026-11-14 B).
              'catalogue',
              'compare',
              // Admin → Reviews (moderation queue on the API, 2026-11-14).
              'reviews',
              // The bell's push card on the admin home (spec 10, 2026-11-15).
              'bell',
              // Admin → Partners: the map a workshop's place is checked on (2026-12-25).
              'map',
              // Admin → Notifications → Messages: the bell and push texts (spec 10).
              'adminNotices',
              // Admin → Content trust lines, the agreement clause and the labour promise (design 2026-11-15).
              'trust',
              // Admin → Workshops: home servicing fields (spec 06, 2026-11-15).
              'homeService',
              // Admin → Staff, Customers (search and view) and Audit log (design 2026-11-15).
              'adminPeople',
              // Admin -> Catalogue rules for "goes well with" and Settings -> PIN waiting list (design 2026-11-15).
              'adminReco',
              'adminBoosts',
              'adminDemand',
              // Real-sign-in (API) admin screens (audit 2026-11-16).
              'adminEmails',
              'adminTier2',
              // Admin → Settings: categories, search, save bar and one-line help per setting (design 2026-11-24).
              'adminSettings',
              // Customers → COD requests (founder ruling 2026-11-26).
              'adminCod',
              // Customers → sign-ups that did not finish (founder 2026-12-24).
              'adminSignups',
              'codRequest',
              'coupons',
              'adminExports',
              'refunds',
              'workshopAnalytics',
              // Analytics → Overview at a glance (2026-12-25).
              'adminGlance',
              // An empty work queue says when the last one came in and offers one step (2026-12-25).
              'adminQuiet',
              // Analytics → Growth tab (2026-12-01).
              'growth',
              // Analytics → Links tab (2026-12-24).
              'adminLinks',
              'adminCampaigns',
              // Analytics → WhatsApp tab (2026-12-25).
              'adminWhatsapp',
              'shopGiveUp',
              'supportThread',
              'storefront',
              // Admin → Ustaad Network (spec 23, task G1) and the access switch in Admin → Settings (A): only the admin
              // parts of the network's namespace, not the member screens' texts.
              'ustaad.admin',
              'ustaad.adminAccess',
              'ustaad.adminTesters',
              // G2: the community manager console (queue, holds, appeals, verify, members, legal, names, own actions).
              'ustaad.console',
              // Admin → Ustaad of the Month (2026-12-08).
              'ustaad.month',
              // Admin → Usage & limits (founder 2026-11-26).
              'adminUsage',
              // Admin → Usage & limits → System health (ops alerts, 2026-12-02).
              'opsHealth',
              // Admin → Layout → Search: pages and features (site search, 2026-12-03).
              'adminSearchNav',
              'siteSearch',
              // Admin → AI usage & cost and Admin → Chatbot (founder 2026-12-01).
              'adminAiCost',
              'adminChatbot',
              // Admin → My Garage (catalogue, paper reminder days, owner flags, suspect odometer readings; 2026-11-29).
              'adminGarage',
              // Admin → Settings → PIN areas (exact PIN boundaries, 2026-11-29).
              'adminPinAreas',
              // Admin → My account (founder 2026-12-08): the reused profile, security and devices cards and the staff texts.
              'staffAccount',
              'accountApi',
              'devices',
              'gstStates',
            ]}
          >
            {/*
            One h1 at every width (a11y; hindi-coverage reads the first h1). From 760 px it is the concept intro; on
            phones it shrinks into one row with Sign out, so two rows of chrome come before the console (founder
            2026-11-30). The guard's own signed-in row then shows from 760 px only.
          */}
            <header
              data-admin-hero
              className="flex items-center justify-between gap-3 tab:block tab:max-w-3xl"
            >
              <div className="min-w-0">
                <Eyebrow className="hidden tab:block">MechDost</Eyebrow>
                <h1 className="font-heading text-xl font-extrabold text-ink tab:mt-4 tab:text-[clamp(34px,4vw,56px)] tab:leading-[1.05] tab:tracking-[-0.03em]">
                  {t('adminTitle')}
                </h1>
              </div>
              <PortalSignOut className="tab:hidden" />
            </header>
            <div className="admin-frame-body mt-4 tab:mt-8">
              <AdminFrame>{children}</AdminFrame>
            </div>
          </ClientMessages>
        </div>
      </Container>
    </AdminGate>
  );
}
