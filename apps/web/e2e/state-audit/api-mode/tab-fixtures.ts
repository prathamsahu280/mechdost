/**
 * The tabs that got an address on 2026-12-25 and that no row had opened before (`API-ADM-TABS`; spec 08 "Admin usability,
 * stage 1"): the service catalogue, the bell and email texts, product boosts, the photos of customers' vehicles, and the
 * riders' lists of Delivery. The first ones are answered in full (the catalogue, the messages, one boost), the rest are empty.
 */
import { EmailTemplateList } from '@mechdost/shared/admin-config-api';
import {
  AdminAgentPage,
  AdminShopModeRequestPage,
  AgentInvitePage,
  AgentPayoutPage,
  AgentPayoutSummary,
} from '@mechdost/shared/delivery/api';
import { AdminOwnerPhotoListDto } from '@mechdost/shared/garage';
import { NoticeTemplateListDto } from '@mechdost/shared/notice-api';
import { ProductBoostCityListDto, ProductBoostListDto } from '@mechdost/shared/product-boosts';
import { AdminServiceTypeListDto } from '@mechdost/shared/service-types';
import { SERVICE_TYPE_SEEDS } from '@mechdost/shared/service-types-seed';
import type { Mock, Reply } from './mock-api.ts';

const uuid = (n: number) => `0190b000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const emptyPage = { items: [], nextCursor: null };
const range = (r: readonly [number, number] | null) => (r ? { minPaise: r[0], maxPaise: r[1] } : null);

const get = (path: RegExp, body: () => unknown, schema?: Mock['schema']): Mock => ({
  method: 'GET',
  path,
  ...(schema ? { schema } : {}),
  reply: (): Reply => ({ body: body() }),
});

/** One message of the editor. Written here: the real catalogue reads the locale files, which Playwright cannot load. */
const notice = (
  key: string,
  audience: 'customer' | 'partner' | 'staff',
  placeholders: string[],
  title: string,
  body: string,
  hi: readonly [title: string, body: string],
) => ({
  key,
  audience,
  category: 'transactional' as const,
  placeholders,
  defaults: { en: { title, body }, hi: { title: hi[0], body: hi[1] } },
});

export function adminTabMocks(): Mock[] {
  return [
    get(
      /^\/admin\/service-types$/,
      () => ({
        services: SERVICE_TYPE_SEEDS.map(({ minutes, est2w, est4w, ...seed }, i) => ({
          ...seed,
          id: uuid(i + 1),
          est2w: range(est2w),
          est4w: range(est4w),
          minutesLow: minutes[0],
          minutesHigh: minutes[1],
          active: true,
          version: 1,
          workshopCount: i,
        })),
      }),
      AdminServiceTypeListDto,
    ),
    get(
      /^\/admin\/notifications\/notices$/,
      () => ({
        templates: [],
        catalogue: [
          notice('order.placed', 'customer', ['code'], 'Order placed', 'We have your order {{code}}.', [
            'ऑर्डर हो गया',
            'आपका ऑर्डर {{code}} हमें मिल गया।',
          ]),
          notice(
            'shop.order_routed',
            'partner',
            ['code'],
            'New order',
            'Order {{code}} waits for your answer.',
            ['नया ऑर्डर', 'ऑर्डर {{code}} आपके जवाब का इंतज़ार कर रहा है।'],
          ),
          notice(
            'staff.new_ticket',
            'staff',
            ['code'],
            'New support request',
            '{{code}} waits for an answer.',
            ['नया सपोर्ट अनुरोध', '{{code}} जवाब का इंतज़ार कर रहा है।'],
          ),
        ],
      }),
      NoticeTemplateListDto,
    ),
    get(/^\/admin\/notifications\/emails$/, () => ({ templates: [] }), EmailTemplateList),
    get(
      /^\/admin\/product-boosts$/,
      () => ({
        boosts: [
          {
            id: uuid(101),
            version: 1,
            product: {
              id: uuid(102),
              slug: 'castrol-activ-20w-40',
              name: 'Castrol Activ 20W-40',
              nameHi: 'Castrol Activ 20W-40 इंजन ऑयल',
            },
            category: { id: uuid(103), name: 'Engine oil', nameHi: 'इंजन ऑयल' },
            city: null,
            kind: 'boost',
            weight: 20,
            sponsored: false,
            sponsorNote: null,
            startsAt: '2026-11-01T00:00:00.000Z',
            endsAt: '2027-01-31T00:00:00.000Z',
            reasonCode: 'promotion',
            note: null,
            status: 'active',
            createdAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      }),
      ProductBoostListDto,
    ),
    get(
      /^\/admin\/product-boosts\/cities$/,
      () => ({ cities: [{ id: uuid(104), code: 'RPR', name: 'Raipur' }] }),
      ProductBoostCityListDto,
    ),
    get(/^\/admin\/garage\/owner-photos$/, () => emptyPage, AdminOwnerPhotoListDto),
    get(/^\/admin\/delivery\/agents$/, () => emptyPage, AdminAgentPage),
    get(/^\/admin\/delivery\/applications$/, () => emptyPage),
    get(/^\/admin\/delivery\/invites$/, () => emptyPage, AgentInvitePage),
    get(/^\/admin\/delivery\/shop-mode-requests$/, () => emptyPage, AdminShopModeRequestPage),
    get(/^\/admin\/delivery\/payouts$/, () => ({ ...emptyPage, totalPaise: 0 }), AgentPayoutPage),
    get(/^\/admin\/delivery\/payouts\/summary$/, () => ({ items: [] }), AgentPayoutSummary),
  ];
}
