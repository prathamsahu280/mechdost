import { readFileSync } from 'node:fs';
import { NextIntlClientProvider } from 'next-intl';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RoutingQueueItem, type RoutingQueueItemDto } from '@mechdost/shared/order-views';
import { AdminRefundDto, type AdminRefund } from '@mechdost/shared/refunds-api';
import { AdminProductListItem, type AdminProductListItemDto } from '@mechdost/shared/admin-catalogue';
import type { AdminCoinActivityView } from '@mechdost/shared/coins-api';
import type { CustomerSearchDto } from '@mechdost/shared/admin-people-api';
import { ServiceRequestSummaryDto, type ServiceRequestSummary } from '@mechdost/shared/service-api';
import { SupportInboxItem, type SupportInboxItemDto } from '@mechdost/shared/support-api';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { hasListToFilter, hasOwnListFilters } from '../src/components/portal/admin-ia/list-filter';
import { ALL_ADMIN_SECTIONS } from '../src/lib/sections';
import { rowMatches } from '../src/components/portal/admin-ia/list-filters';
import { ORDER_FLAGS, OrderRows, orderMatches } from '../src/components/portal/admin-orders-api';
import { RefundRows } from '../src/components/portal/admin-refunds-api';
import { SERVICE_FLAGS, ServiceRows, serviceMatches } from '../src/components/portal/admin-services-api';
import { RoadsideRows, roadsideMatches, vehicleLabel } from '../src/components/portal/admin-roadside';
import { InboxRows, supportMatchesFlags } from '../src/components/portal/admin-support-api';
import {
  PARTNER_FLAGS,
  PartnerRows,
  partnerMatches,
  type PartnerListRow,
} from '../src/components/portal/admin-partners-list';
import {
  PRODUCT_FLAGS,
  ProductRows,
  productMatches,
  topBrands,
} from '../src/components/portal/admin-catalogue-list';
import { CoinRows, COIN_FLAGS, coinMatches } from '../src/components/portal/admin-coins-api';
import {
  CUSTOMER_SEARCH_MIN,
  CustomerRows,
  customerSearchReady,
} from '../src/components/portal/admin-customer-view-api';
import { ListFilterBar } from '../src/components/portal/admin-ia/list-filters';
import { REFUND_FLAGS, refundMatchesFlag } from '../src/lib/refund-views';
import type { RoadsideQueueItem } from '../src/lib/roadside';

/**
 * Refunds, Support inbox and Roadside queue use the shared admin components (spec 08 "Admin shell"): the table renders
 * a row per item (a real table and the stacked cards), each row has its own kebab, the filter chips narrow the rows,
 * and the interim DOM filter row is off for these sections. There is no DOM test environment in this package, so
 * the open/close/focus behaviour of the panel is pinned by the source guards at the end and checked in the browser.
 */
const refund = (over: Partial<AdminRefund>): AdminRefund =>
  AdminRefundDto.parse({
    id: 'r1',
    status: 'requested',
    version: 1,
    source: 'order_rejected',
    reasonCode: 'order_rejected',
    note: null,
    amountPaise: 148_000,
    orderCode: 'MD-RPR-2026-AAAAAA',
    groupCode: 'G1',
    paymentMethod: 'razorpay',
    mode: 'source',
    destinationMasked: null,
    manualReference: null,
    requestedBy: null,
    approvedBy: null,
    requestedAt: '2026-12-10T05:00:00.000Z',
    decidedAt: null,
    processedAt: null,
    rejectReasonCode: null,
    failureCode: null,
    providerReportedPaise: null,
    providerRefundId: null,
    settleReasonCode: null,
    creditNote: null,
    overdue: false,
    canApprove: true,
    canSettle: false,
    ...over,
  });

const ticket = (over: Partial<SupportInboxItemDto>): SupportInboxItemDto =>
  SupportInboxItem.parse({
    code: 'REQ-AAAA',
    kind: 'other',
    status: 'open',
    channel: 'web',
    orderCode: null,
    slaAckDue: '2099-01-01T00:00:00.000Z',
    slaResolveDue: '2099-01-02T00:00:00.000Z',
    createdAt: '2026-12-10T05:00:00.000Z',
    version: 1,
    acknowledged: false,
    customerName: 'Pooja Tiwari',
    ...over,
  });

const order = (over: Partial<RoutingQueueItemDto>): RoutingQueueItemDto =>
  RoutingQueueItem.parse({
    code: 'MD-RPR-2026-AAAAAA',
    status: 'placed',
    pincode: '492001',
    placedAt: '2026-12-10T05:00:00.000Z',
    totalPaise: 148_000,
    items: 2,
    version: 1,
    attempts: 0,
    gaveUpReason: null,
    offer: null,
    ...over,
  });

const request = (over: Partial<ServiceRequestSummary>): ServiceRequestSummary =>
  ServiceRequestSummaryDto.parse({
    code: 'SR-RPR-2026-AAAAAA',
    status: 'requested',
    version: 1,
    workshop: null,
    vehicle: { type: '2W', text: 'Honda Activa' },
    services: [],
    preferredDate: '2026-12-12',
    preferredSlot: 'morning',
    pincode: '492001',
    waitingForCustomer: false,
    serviceMode: 'workshop',
    createdAt: '2026-12-10T05:00:00.000Z',
    updatedAt: '2026-12-10T05:00:00.000Z',
    ...over,
  });

const stop = (over: Partial<RoadsideQueueItem>): RoadsideQueueItem => ({
  code: 'RSA-1',
  status: 'requested',
  version: 1,
  vehicleType: '2W',
  problemType: null,
  pincode: '492001',
  waitingSeconds: 120,
  workshopName: null,
  offerExpiresAt: null,
  attempts: 0,
  disputed: false,
  ...over,
});

function render(el: ReactElement, locale: 'en' | 'hi' = 'en'): string {
  return renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: locale === 'en' ? en : hi,
      timeZone: 'Asia/Kolkata',
      children: el,
    }),
  );
}

describe('Refunds list', () => {
  const rows = [
    refund({ id: 'a', orderCode: 'MD-RPR-2026-AAAAAA', overdue: true }),
    refund({
      id: 'b',
      orderCode: 'MD-RPR-2026-BBBBBB',
      mode: 'bank_upi',
      canApprove: false,
      requestedBy: 'u1',
    }),
  ];
  it('renders a table row and a card per refund with a kebab named after the order', () => {
    const html = render(createElement(RefundRows, { rows, onOpen: () => undefined }));
    expect(html).toContain('<table');
    for (const code of ['MD-RPR-2026-AAAAAA', 'MD-RPR-2026-BBBBBB']) {
      expect(html).toContain(code);
      expect(html).toContain(`Row actions: ${code}`);
    }
    expect(html).toContain('₹1,480');
    expect(html).toContain('Overdue');
    expect(html).toContain('text-right tabular-nums');
  });
  it('renders in Hindi', () => {
    const html = render(createElement(RefundRows, { rows, onOpen: () => undefined }), 'hi');
    expect(html).toContain(hi.refunds.tableCaption);
    expect(html).toContain(hi.refunds.status_requested);
  });
  it('narrows with the filter chips and the search', () => {
    const [a, b] = rows;
    if (!a || !b) throw new Error('fixture');
    expect(rows.filter((r) => refundMatchesFlag(r, 'overdue'))).toEqual([a]);
    expect(rows.filter((r) => refundMatchesFlag(r, 'manual'))).toEqual([b]);
    expect(rows.filter((r) => refundMatchesFlag(r, 'canApprove'))).toEqual([a]);
    expect(rows.filter((r) => refundMatchesFlag(r, 'bySystem'))).toEqual([a]);
    expect(rowMatches('MD-RPR-2026-BBBBBB ₹1,480', { query: 'bbbb', flags: [] })).toBe(true);
    expect(rowMatches('MD-RPR-2026-AAAAAA', { query: 'bbbb', flags: [] })).toBe(false);
  });
  it('has a label in both languages for every filter', () => {
    for (const f of REFUND_FLAGS) {
      expect(en.refunds[`filter_${f}`]).toBeTruthy();
      expect(hi.refunds[`filter_${f}`]).toBeTruthy();
    }
  });
});

describe('Support inbox list', () => {
  const rows = [
    ticket({ code: 'REQ-AAAA', channel: 'whatsapp' }),
    ticket({
      code: 'REQ-BBBB',
      slaAckDue: '2020-01-01T00:00:00.000Z',
      assignee: { id: 'u1', name: 'Asha' },
    }),
  ];
  it('renders every request with a kebab and flags the overdue one', () => {
    const html = render(createElement(InboxRows, { rows, onOpen: () => undefined }));
    expect(html).toContain('REQ-AAAA');
    expect(html).toContain('REQ-BBBB');
    expect(html).toContain('Row actions: REQ-BBBB');
    expect(html).toContain(en.support.overdueAck);
  });
  it('narrows with overdue, WhatsApp and not-assigned chips', () => {
    const [a, b] = rows;
    if (!a || !b) throw new Error('fixture');
    expect(rows.filter((r) => supportMatchesFlags(r, ['overdue']))).toEqual([b]);
    expect(rows.filter((r) => supportMatchesFlags(r, ['whatsapp']))).toEqual([a]);
    expect(rows.filter((r) => supportMatchesFlags(r, ['unassigned']))).toEqual([a]);
    expect(rows.filter((r) => supportMatchesFlags(r, []))).toEqual(rows);
  });
});

describe('Orders list', () => {
  const rows = [
    order({ code: 'MD-RPR-2026-AAAAAA' }),
    order({ code: 'MD-RPR-2026-BBBBBB', remote: true, attempts: 2, totalPaise: 250_000 }),
    order({ code: 'MD-RPR-2026-CCCCCC', sellOnOrder: true, deliveryMode: 'agent' }),
  ];
  it('renders a row and a kebab per order with the total right-aligned', () => {
    const html = render(createElement(OrderRows, { rows, group: 'needs', onOpen: () => undefined }));
    expect(html).toContain('<table');
    for (const r of rows) {
      expect(html).toContain(r.code);
      expect(html).toContain(`Row actions: ${r.code}`);
    }
    expect(html).toContain('₹2,500');
    expect(html).toContain(en.portal.remoteTag);
    expect(html).toContain('text-right tabular-nums');
  });
  it('shows who the offer went to in the awaiting queue', () => {
    const offered = order({
      status: 'awaiting_shop',
      offer: { shop: 'Raipur Spares', expiresAt: '2099-01-01T00:00:00.000Z' },
    });
    const html = render(
      createElement(OrderRows, { rows: [offered], group: 'awaiting', onOpen: () => undefined }),
    );
    expect(html).toContain('Raipur Spares');
  });
  it('renders in Hindi', () => {
    const html = render(createElement(OrderRows, { rows, group: 'needs', onOpen: () => undefined }), 'hi');
    expect(html).toContain(hi.portal.orders_tableCaption);
    expect(html).toContain(hi.portal.queue_needs);
  });
  it('the chips narrow further', () => {
    const codes = (f: string[]) => rows.filter((r) => orderMatches(r, f)).map((r) => r.code.slice(-6));
    expect(codes([])).toEqual(['AAAAAA', 'BBBBBB', 'CCCCCC']);
    expect(codes(['remote'])).toEqual(['BBBBBB']);
    expect(codes(['retried'])).toEqual(['BBBBBB']);
    expect(codes(['sellOnOrder'])).toEqual(['CCCCCC']);
    expect(codes(['agent'])).toEqual(['CCCCCC']);
    expect(codes(['remote', 'sellOnOrder'])).toEqual([]);
  });
  it('has a label in both languages for every filter', () => {
    for (const f of ORDER_FLAGS) {
      expect(en.portal[`orderFilter_${f}`]).toBeTruthy();
      expect(hi.portal[`orderFilter_${f}`]).toBeTruthy();
    }
  });
});

describe('Services list', () => {
  const rows = [
    request({ code: 'SR-RPR-2026-AAAAAA' }),
    request({
      code: 'SR-RPR-2026-BBBBBB',
      workshop: { slug: 'raipur-auto', name: 'Raipur Auto' },
      serviceMode: 'home',
      waitingForCustomer: true,
      vehicle: { type: '4W', text: 'Maruti Swift' },
    }),
  ];
  it('renders a row and a kebab per request', () => {
    const html = render(createElement(ServiceRows, { rows, onOpen: () => undefined }));
    expect(html).toContain('<table');
    for (const r of rows) {
      expect(html).toContain(r.code);
      expect(html).toContain(`Row actions: ${r.code}`);
    }
    expect(html).toContain('Raipur Auto');
    expect(html).toContain('Maruti Swift');
  });
  it('renders in Hindi', () => {
    const html = render(createElement(ServiceRows, { rows, onOpen: () => undefined }), 'hi');
    expect(html).toContain(hi.portal.svc_tableCaption);
  });
  it('the chips narrow further', () => {
    const codes = (f: string[]) => rows.filter((r) => serviceMatches(r, f)).map((r) => r.code.slice(-6));
    expect(codes([])).toEqual(['AAAAAA', 'BBBBBB']);
    expect(codes(['home'])).toEqual(['BBBBBB']);
    expect(codes(['noWorkshop'])).toEqual(['AAAAAA']);
    expect(codes(['waiting'])).toEqual(['BBBBBB']);
    expect(codes(['twoWheeler'])).toEqual(['AAAAAA']);
    expect(codes(['fourWheeler'])).toEqual(['BBBBBB']);
  });
  it('has a label in both languages for every filter', () => {
    for (const f of SERVICE_FLAGS) {
      expect(en.portal[`svcFilter_${f}`]).toBeTruthy();
      expect(hi.portal[`svcFilter_${f}`]).toBeTruthy();
    }
  });
});

describe('Roadside queue list', () => {
  const rows = [
    stop({ code: 'RSA-1' }),
    stop({ code: 'RSA-2', status: 'offered', workshopName: 'Raipur Auto', waitingSeconds: 900 }),
    stop({ code: 'RSA-3', disputed: true }),
  ];
  it('renders a row per request with waiting minutes right-aligned', () => {
    const html = render(createElement(RoadsideRows, { rows, onOpen: () => undefined }));
    for (const r of rows) expect(html).toContain(r.code);
    expect(html).toContain('15 min');
    expect(html).toContain('Row actions: RSA-2');
    expect(html).toContain(en.roadside.admin_disputed);
  });
  it('status chips combine as either; the others narrow further', () => {
    const codes = (flags: string[]) => rows.filter((r) => roadsideMatches(r, flags)).map((r) => r.code);
    expect(codes([])).toEqual(['RSA-1', 'RSA-2', 'RSA-3']);
    expect(codes(['offered'])).toEqual(['RSA-2']);
    expect(codes(['requested', 'offered'])).toEqual(['RSA-1', 'RSA-2', 'RSA-3']);
    expect(codes(['disputed'])).toEqual(['RSA-3']);
    expect(codes(['longWait'])).toEqual(['RSA-2']);
    expect(codes(['requested', 'longWait'])).toEqual([]);
  });
});

describe('Roadside vehicle labels', () => {
  it('shows the vehicle type in words in both languages and keeps unknown codes', () => {
    const en2 = (k: string) => (en.roadside as Record<string, string>)[k] ?? k;
    const hi2 = (k: string) => (hi.roadside as Record<string, string>)[k] ?? k;
    expect(vehicleLabel(en2, '2W')).toBe('Two-wheeler');
    expect(vehicleLabel(hi2, '4W')).toBe('चारपहिया');
    expect(vehicleLabel(en2, 'bike')).toBe('bike');
  });
});

describe('Partners list', () => {
  const rows: PartnerListRow[] = [
    {
      key: 'shop:s1',
      kind: 'shop',
      id: 's1',
      name: 'Shankar Auto Hub',
      place: 'Shankar Nagar',
      pincode: '492007',
      status: 'approved',
    },
    {
      key: 'shop:s2',
      kind: 'shop',
      id: 's2',
      name: 'New Parts',
      place: 'Pandri',
      pincode: '492004',
      status: 'pending',
    },
    {
      key: 'workshop:w1',
      kind: 'workshop',
      id: 'w1',
      name: 'Raipur Garage',
      place: 'Telibandha',
      pincode: '492006',
      status: 'paused',
    },
    {
      key: 'mechanic:MCH-1',
      kind: 'mechanic',
      id: 'MCH-1',
      name: 'Ramesh',
      place: '',
      pincode: '492001',
      status: 'suspended',
    },
  ];
  const keys = (f: string[]) => rows.filter((r) => partnerMatches(r, f)).map((r) => r.id);
  it('renders a row and a named kebab per partner with the kind and status in words', () => {
    const html = render(createElement(PartnerRows, { rows, onOpen: () => undefined }));
    expect(html).toContain('<table');
    for (const r of rows) {
      expect(html).toContain(r.name);
      expect(html).toContain(`Row actions: ${r.name}`);
    }
    expect(html).toContain('Workshop');
    expect(html).toContain('Suspended');
  });
  it('renders in Hindi', () => {
    const html = render(createElement(PartnerRows, { rows, onOpen: () => undefined }), 'hi');
    expect(html).toContain(hi.portal.partners_tableCaption);
    expect(html).toContain(hi.portal.partnersKind_workshop);
  });
  it('kind chips combine as either, status chips as either, and the two groups narrow each other', () => {
    expect(keys([])).toEqual(['s1', 's2', 'w1', 'MCH-1']);
    expect(keys(['kind_shop'])).toEqual(['s1', 's2']);
    expect(keys(['kind_shop', 'kind_mechanic'])).toEqual(['s1', 's2', 'MCH-1']);
    expect(keys(['pending'])).toEqual(['s2']);
    expect(keys(['paused'])).toEqual(['w1', 'MCH-1']);
    expect(keys(['kind_shop', 'paused'])).toEqual([]);
  });
  it('has a label in both languages for every filter', () => {
    for (const f of PARTNER_FLAGS) {
      expect(en.portal[`partnersFilter_${f}`]).toBeTruthy();
      expect(hi.portal[`partnersFilter_${f}`]).toBeTruthy();
    }
  });
});

describe('Catalogue products list', () => {
  const prod = (over: Partial<AdminProductListItemDto>): AdminProductListItemDto =>
    AdminProductListItem.parse({
      slug: 'p',
      status: 'live',
      version: 1,
      brand: 'Exide',
      category: 'batteries',
      name: 'Battery',
      nameHi: null,
      specSummary: null,
      specSummaryHi: null,
      compatibility: null,
      compatibilityHi: null,
      description: null,
      descriptionHi: null,
      highlights: [],
      highlightsHi: [],
      vehicleTypes: [],
      segments: [],
      rejectionReason: null,
      missingHindi: [],
      sku: 'EXI-1',
      mrpFromPaise: 150_000,
      photo: { path: 'abc', alt: 'x', width: 10, height: 10, lqip: null, cdn: null },
      ...over,
    });
  const rows = [
    prod({ slug: 'a', name: 'Alpha', brand: 'Exide', category: 'batteries' }),
    prod({
      slug: 'b',
      name: 'Beta',
      brand: 'MRF',
      category: 'tyres',
      status: 'draft',
      mrpFromPaise: null,
      photo: null,
    }),
    prod({ slug: 'c', name: 'Gamma', brand: 'MRF', category: 'tyres', sku: null }),
  ];
  const slugs = (f: string[]) => rows.filter((r) => productMatches(r, f)).map((r) => r.slug);
  it('renders a row per product with the photo, SKU and price right-aligned, and a named kebab', () => {
    const html = render(
      createElement(ProductRows, {
        rows,
        selected: new Set<string>(),
        onToggle: () => undefined,
        onOpen: () => undefined,
      }),
    );
    expect(html).toContain('<table');
    for (const r of rows) {
      expect(html).toContain(r.name);
      expect(html).toContain(`Row actions: ${r.brand} ${r.name}`);
    }
    expect(html).toContain('EXI-1');
    expect(html).toContain('₹1,500');
    expect(html).toContain('<img');
    expect(html).toContain('text-right tabular-nums');
  });
  it('renders in Hindi', () => {
    const html = render(
      createElement(ProductRows, {
        rows,
        selected: new Set<string>(),
        onToggle: () => undefined,
        onOpen: () => undefined,
      }),
      'hi',
    );
    expect(html).toContain(hi.portal.cat_status_draft);
    expect(html).toContain(hi.portal.cat_tableCaption);
  });
  it('narrows with status, price, category and brand chips (the same group is "either")', () => {
    expect(slugs([])).toEqual(['a', 'b', 'c']);
    expect(slugs(['live'])).toEqual(['a', 'c']);
    expect(slugs(['notLive'])).toEqual(['b']);
    expect(slugs(['priced'])).toEqual(['a', 'c']);
    expect(slugs(['cat:tyres'])).toEqual(['b', 'c']);
    expect(slugs(['cat:tyres', 'cat:batteries'])).toEqual(['a', 'b', 'c']);
    expect(slugs(['cat:tyres', 'live'])).toEqual(['c']);
    expect(slugs(['brand:Exide'])).toEqual(['a']);
  });
  it('offers the most common brands first', () => {
    expect(topBrands(rows, 1)).toEqual(['MRF']);
  });
  it('has a label in both languages for every fixed filter', () => {
    for (const f of PRODUCT_FLAGS) {
      expect(en.portal[`catFilter_${f}`]).toBeTruthy();
      expect(hi.portal[`catFilter_${f}`]).toBeTruthy();
    }
  });
});

describe('Coins activity list', () => {
  type Entry = AdminCoinActivityView['entries'][number];
  const NOW = Date.parse('2026-12-14T06:00:00.000Z');
  const entry = (over: Partial<Entry>): Entry => ({
    id: 'e',
    delta: 10,
    kind: 'earn',
    reasonCode: 'order',
    note: null,
    orderCode: 'MD-RPR-2026-AAAAAA',
    createdAt: '2026-12-14T05:00:00.000Z',
    expiresAt: null,
    userId: '0194f0c0-0000-7000-8000-000000000001',
    ...over,
  });
  const rows = [
    entry({ id: 'a' }),
    entry({ id: 'b', delta: -40, kind: 'redeem', createdAt: '2026-12-10T05:00:00.000Z' }),
    entry({
      id: 'c',
      delta: -5,
      kind: 'adjust',
      reasonCode: 'goodwill',
      note: 'Typed note',
      createdAt: '2026-11-01T05:00:00.000Z',
    }),
  ];
  const ids = (f: string[]) => rows.filter((r) => coinMatches(r, f, NOW)).map((r) => r.id);
  it('renders a row per entry with the signed amount right-aligned and a named kebab', () => {
    const html = render(createElement(CoinRows, { rows, onOpen: () => undefined }));
    expect(html).toContain('<table');
    expect(html).toContain('+10');
    expect(html).toContain('−40');
    expect(html).toContain('text-right tabular-nums');
    expect(html).toContain('Row actions:');
  });
  it('renders in Hindi', () => {
    const html = render(createElement(CoinRows, { rows, onOpen: () => undefined }), 'hi');
    expect(html).toContain(hi.portal.coins_tableCaption);
  });
  it('narrows by credit or debit, by kind and by date', () => {
    expect(ids([])).toEqual(['a', 'b', 'c']);
    expect(ids(['credit'])).toEqual(['a']);
    expect(ids(['debit'])).toEqual(['b', 'c']);
    expect(ids(['kind_redeem', 'kind_adjust'])).toEqual(['b', 'c']);
    expect(ids(['kind_redeem', 'debit'])).toEqual(['b']);
    expect(ids(['today'])).toEqual(['a']);
    expect(ids(['week'])).toEqual(['a', 'b']);
    expect(ids(['month'])).toEqual(['a', 'b']);
  });
  it('has a label in both languages for every filter', () => {
    for (const f of COIN_FLAGS) {
      expect(en.portal[`coinsFilter_${f}`]).toBeTruthy();
      expect(hi.portal[`coinsFilter_${f}`]).toBeTruthy();
    }
  });
});

describe('Customers search list', () => {
  const rows: CustomerSearchDto['results'] = [
    {
      id: '0194f0c0-0000-7000-8000-000000000001',
      name: 'Asha Verma',
      phoneMasked: '******4321',
      emailMasked: 'a***@example.com',
      status: 'active',
      createdAt: '2026-11-02T05:00:00.000Z',
    },
    {
      id: '0194f0c0-0000-7000-8000-000000000002',
      name: null,
      phoneMasked: null,
      emailMasked: null,
      status: 'deactivated',
      createdAt: '2026-11-03T05:00:00.000Z',
    },
  ];
  it('renders a row and a named kebab per customer with only masked contact details', () => {
    const html = render(createElement(CustomerRows, { rows, onOpen: () => undefined }));
    expect(html).toContain('<table');
    expect(html).toContain('Asha Verma');
    expect(html).toContain('Row actions: Asha Verma');
    expect(html).toContain('******4321');
    expect(html).not.toMatch(/\d{10}/);
  });
  it('renders in Hindi', () => {
    const html = render(createElement(CustomerRows, { rows, onOpen: () => undefined }), 'hi');
    expect(html).toContain(hi.adminPeople.customer_tableCaption);
    expect(html).toContain(hi.adminPeople.customer_noName);
  });
  it('searches the server only for a typed text of enough characters', () => {
    expect(CUSTOMER_SEARCH_MIN).toBe(3);
    expect(customerSearchReady('as')).toBe(false);
    expect(customerSearchReady('  as  ')).toBe(false);
    expect(customerSearchReady('asha')).toBe(true);
    expect(customerSearchReady('9876543210')).toBe(true);
  });
  it('the shared search box can carry its own label, placeholder and id', () => {
    const html = render(
      createElement(ListFilterBar, {
        filters: [],
        state: { query: '', flags: [] },
        onQuery: () => undefined,
        onToggle: () => undefined,
        onClear: () => undefined,
        shown: 0,
        total: 0,
        searchId: 'customer-q',
        searchLabel: 'Find a customer',
        searchPlaceholder: 'Phone, email, code or name',
      }),
    );
    expect(html).toContain('id="customer-q"');
    expect(html).toContain('Find a customer');
    expect(html).toContain('placeholder="Phone, email, code or name"');
  });
});

describe('Interim filter layer', () => {
  it('is off for the converted sections and stays for the rest', () => {
    expect(hasOwnListFilters('refunds', true, 'waiting')).toBe(true);
    expect(hasOwnListFilters('support', true, 'active')).toBe(true);
    expect(hasOwnListFilters('orders', true, 'needs')).toBe(true);
    expect(hasOwnListFilters('services', true, 'active')).toBe(true);
    expect(hasOwnListFilters('roadside', false, 'queue')).toBe(true);
    expect(hasOwnListFilters('partners', true, 'list')).toBe(true);
    expect(hasOwnListFilters('coins', true, null)).toBe(true);
    expect(hasOwnListFilters('customers', true, 'accounts')).toBe(true);
    expect(hasOwnListFilters('customers', true, 'cod')).toBe(false);
    expect(hasOwnListFilters('customers', true, 'signups')).toBe(true);
    expect(hasOwnListFilters('customers', true, null)).toBe(true);
    expect(hasOwnListFilters('customers', false, 'accounts')).toBe(false);
    expect(hasOwnListFilters('coins', false, null)).toBe(false);
    expect(hasOwnListFilters('catalogue', true, 'products')).toBe(true);
    expect(hasOwnListFilters('catalogue', true, 'segments')).toBe(false);
    expect(hasOwnListFilters('catalogue', false, 'products')).toBe(false);
    expect(hasOwnListFilters('partners', true, 'prices')).toBe(false);
    expect(hasOwnListFilters('partners', false, 'list')).toBe(false);
    expect(hasOwnListFilters('roadside', true, 'settings')).toBe(false);
    // The browser demo's refund and support screens are other components and keep it.
    expect(hasOwnListFilters('refunds', false, null)).toBe(false);
    expect(hasOwnListFilters('support', false, null)).toBe(false);
    expect(hasOwnListFilters('orders', false, null)).toBe(false);
    for (const s of ['content', 'layout']) {
      expect(hasOwnListFilters(s, true, null)).toBe(false);
    }
  });
});

describe('The interim filter bar stands only over a list (founder 2026-12-25)', () => {
  // Every admin screen is named here, so a new one has to be decided.
  const LISTS = [
    'orders',
    'refunds',
    'services',
    'roadside',
    'delivery',
    'quotes',
    'garage',
    'applications',
    'partners',
    'catalogue',
    'customers',
    'reviews',
    'support',
    'coins',
    'coupons',
    'content',
    'layout',
    'notifications',
    'staff',
    'errors',
    'chatbot',
  ];
  const NO_LIST = ['analytics', 'ustaad', 'usage', 'ai_cost', 'exports', 'account', 'settings', 'audit'];

  it('names every screen once', () => {
    expect([...LISTS, ...NO_LIST, 'overview'].sort()).toEqual([...ALL_ADMIN_SECTIONS].sort());
  });
  it.each(NO_LIST)('%s: a report, a console or a form, nothing to filter', (section) => {
    expect(hasListToFilter(section, null)).toBe(false);
    expect(hasListToFilter(section, 'anything')).toBe(false);
  });
  it('the Mechanic Network: only on its two plain lists, the reserved names and the own actions', () => {
    for (const place of ['names', 'audit']) expect(hasListToFilter('ustaad', place), place).toBe(true);
    for (const place of ['queue', 'holds', 'members', 'verify', 'analytics', 'settings'])
      expect(hasListToFilter('ustaad', place), place).toBe(false);
  });
  it('the home layout without tabs is its form, never cut after eight rows', () => {
    expect(hasListToFilter('layout', null)).toBe(false);
  });
  it.each(LISTS.filter((section) => section !== 'layout'))('%s has a list', (section) => {
    expect(hasListToFilter(section, null)).toBe(true);
  });
  it.each([
    ['layout', 'home', 'search'],
    ['content', 'policies', 'texts'],
    ['partners', 'agreement', 'prices'],
    ['roadside', 'settings', 'queue'],
  ])('%s: not on its part "%s", still on "%s"', (section, without, withList) => {
    expect(hasListToFilter(section, without)).toBe(false);
    expect(hasListToFilter(section, withList)).toBe(true);
  });
});

describe('Side panel wiring (guards; the behaviour is the shared SidePanel)', () => {
  const read = (f: string) => readFileSync(new URL(`../src/components/portal/${f}`, import.meta.url), 'utf8');
  it.each([
    'admin-refunds-api.tsx',
    'admin-support-api.tsx',
    'admin-roadside.tsx',
    'admin-orders-api.tsx',
    'admin-services-api.tsx',
  ])('%s opens its detail in the side panel, never in place', (f) => {
    const src = read(f);
    expect(src).toContain('<SidePanel');
    expect(src).toContain('<ListFilterBar');
    expect(src).toContain('<DataTable');
    expect(src).toMatch(/<AdminHeaderActions\s+menu=/);
    expect(src).not.toContain('aria-expanded={open}');
  });
  it.each(['admin-refunds-api.tsx', 'admin-orders-api.tsx', 'admin-services-api.tsx'])(
    '%s lets Esc close an open form before the panel and returns focus to its footer button',
    (f) => {
      const src = read(f);
      expect(src).toContain('onEscape={() =>');
      expect(src).toContain('useDisclosureFocus(');
    },
  );
  it('keeps the panel mounted when it closes so the browser can return focus to the opener', () => {
    expect(read('admin-support-api.tsx')).toContain('last.current');
    expect(read('admin-roadside.tsx')).toContain('last.current');
    expect(read('admin-orders-api.tsx')).toContain('last.current');
    expect(read('admin-services-api.tsx')).toContain('last.current');
    expect(read('admin-refunds-api.tsx')).toMatch(/<RefundPanel\s+refund=\{record\}/);
  });
});

describe('Editor section headers (Content, Layout, Notifications)', () => {
  const read = (f: string) => readFileSync(new URL(`../src/components/portal/${f}`, import.meta.url), 'utf8');
  it.each(['content', 'layout', 'notifications'] as const)(
    '%s has a one-line purpose in both languages under the shared title',
    (section) => {
      const enLine = en.portal[`adminHeader_${section}`];
      const hiLine = hi.portal[`adminHeader_${section}`];
      expect(enLine.length).toBeGreaterThan(10);
      expect(enLine.length).toBeLessThanOrEqual(110);
      expect(hiLine.length).toBeGreaterThan(10);
      expect(enLine).not.toContain('\n');
    },
  );
  it('keeps the editors free of a second page title and at most one header action each', () => {
    for (const f of [
      'admin-layout-api.tsx',
      'admin-notifications-api.tsx',
      'admin-notifications.tsx',
      'admin-content-api.tsx',
    ]) {
      let src: string;
      try {
        src = read(f);
      } catch {
        continue;
      }
      expect(src, f).not.toMatch(/<h1\b/);
      expect((src.match(/<AdminHeaderActions>/g) ?? []).length, f).toBeLessThanOrEqual(1);
    }
  });
});
