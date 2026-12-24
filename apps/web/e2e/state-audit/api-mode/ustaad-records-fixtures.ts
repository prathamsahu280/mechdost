/**
 * Typed fixtures of the Mechanic Network "My orders" and "My services" screens (founder 2026-12-13) for the API-mode
 * audit. Every body carries the shared schema the screen parses with (hard rule 4). Sample names only.
 *
 * Row states: `list=few|empty|error`; every row `stress=long-text` (a long workshop name).
 */
import { MyOrdersDto } from '@mechdost/shared/checkout-api';
import { ServiceRequestPageDto } from '@mechdost/shared/service-api';
import type { AuditCase } from '../cases.ts';
import type { Mock } from './mock-api.ts';
import { failed, get, iso, LONG_EN, LONG_HI, long, meMember } from './ustaad-member-fixtures.ts';

const order = (n: number, status: string, minutesAgo: number) => ({
  code: `MD-RPR-2026-ABC${String(n).padStart(3, '0')}`,
  placedAt: iso(minutesAgo),
  totalPaise: 129_900 + n * 5_000,
  placedTotalPaise: 129_900 + n * 5_000,
  paymentMethod: 'cod',
  paymentStatus: status === 'delivered' ? 'paid' : 'pending',
  orders: [
    { code: `MD-RPR-2026-ABC${String(n).padStart(3, '0')}-1`, status, totalPaise: 129_900 + n * 5_000 },
  ],
});

export function ustaadOrdersMocks(): Mock[] {
  return [
    meMember(),
    get(/^\/orders$/, MyOrdersDto, (c) => {
      if (c.state.list === 'error') return failed();
      if (c.state.list === 'empty') return { body: { orders: [], nextCursor: null } };
      return {
        body: {
          orders: [
            order(1, 'delivered', 3_000),
            order(2, 'out_for_delivery', 600),
            order(3, 'cancelled', 9_000),
          ],
          nextCursor: null,
        },
      };
    }),
  ];
}

/** The API gives the workshop's name in the page's language (`localized` in `repo/service-requests.ts`). */
const workshopName = (c: AuditCase) => {
  const hi = c.locale === 'hi';
  const name = hi ? 'श्री ऑटो केयर' : 'Shree Auto Care';
  return long(c) ? `${name} ${hi ? LONG_HI : LONG_EN}` : name;
};

const request = (c: AuditCase, n: number, status: string) => ({
  code: `SR-RPR-2026-QQ${String(n).padStart(3, '0')}`,
  status,
  version: 1,
  workshop: { slug: 'shree-auto-care', name: workshopName(c) },
  vehicle: { type: '2W', text: 'Splendor Plus' },
  services: [{ key: 'general_service', title: 'General service', lowPaise: 40_000, highPaise: 60_000 }],
  preferredDate: '2026-12-20',
  preferredSlot: 'morning',
  pincode: '492004',
  waitingForCustomer: n === 2,
  serviceMode: 'workshop',
  createdAt: iso(2_000 * n),
  updatedAt: iso(1_000 * n),
});

export function ustaadServicesMocks(): Mock[] {
  return [
    meMember(),
    get(/^\/service-requests$/, ServiceRequestPageDto, (c) => {
      if (c.state.list === 'error') return failed();
      if (c.state.list === 'empty') return { body: { items: [], nextCursor: null } };
      return {
        body: {
          items: [request(c, 1, 'completed'), request(c, 2, 'proposed'), request(c, 3, 'requested')],
          nextCursor: null,
        },
      };
    }),
  ];
}
