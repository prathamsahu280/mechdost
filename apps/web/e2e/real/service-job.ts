/**
 * One workshop job as the API describes it, for the workshop's and the customer's screens. The test says what the API answers
 * after each step (`after`) or that it refuses it (`refuse`), and reads what the screen sent (`sent`). No server rule lives here:
 * which step may follow which, revisions, stale versions and the bill are tested in `packages/db/test/service-requests.test.ts`.
 */
import {
  BillCreatedDto,
  EstimateSentDto,
  ServiceChangedDto,
  ServiceRequestDetailDto,
  ServiceRequestPageDto,
  type EstimateItem,
  type ServiceBillView,
  type ServiceRequestDetail,
} from '@mechdost/shared/service-api';
import { computeServiceBill } from '@mechdost/shared/service-bill';
import { ServicePhotosDto } from '@mechdost/shared/service-photos';
import { detailOf, summaryOf } from '../state-audit/api-mode/home-fixtures.ts';
import type { Mock, Reply } from '../state-audit/api-mode/mock-api.ts';
import { buildCases } from '../state-audit/cases.ts';

type Decision = EstimateItem['decision'];
const AT = '2026-11-16T06:30:00.000Z';

/** The audit's request, booked at the workshop instead of at home, in the page's language. */
export function job(locale: 'en' | 'hi', over: Partial<ServiceRequestDetail> = {}): ServiceRequestDetail {
  const [c] = buildCases();
  if (!c) throw new Error('no audit case');
  const base = detailOf('confirmed', { ...c, locale, state: {} });
  return { ...base, serviceMode: 'workshop', home: null, ...over };
}

/** General service ₹1,150 and front brake pads ₹1,200, both with 18 % GST. */
export function estimate(revision: number, ...decisions: [Decision, Decision]) {
  const line = (lineNo: number, description: string, serviceKey: string | null, unitPaise: number) => ({
    id: `line-${String(revision)}-${String(lineNo)}`,
    lineNo,
    description,
    serviceKey,
    qty: 1,
    unitPaise,
    gstRateBp: 1800,
  });
  return {
    id: `estimate-${String(revision)}`,
    revision,
    status: decisions.includes('pending') ? ('sent' as const) : ('decided' as const),
    items: [
      { ...line(1, 'General service (2W)', 'routine2w', 115_000), decision: decisions[0] },
      { ...line(2, 'Brake pads (front)', null, 120_000), decision: decisions[1] },
    ],
  };
}

export const billOf = (items: EstimateItem[], paid = false): ServiceBillView => ({
  ...computeServiceBill(items, { gstRegistered: true }),
  gstRegistered: true,
  billedAt: AT,
  labourPromiseDays: null,
  paidAt: paid ? AT : null,
  method: paid ? 'cash' : null,
});

/**
 * The portal's list a status is in, as `listWorkshopRequests` sorts them (`packages/db/src/repo/service-jobs.ts`); not named
 * here = `active`, and a paid job is still there. `none`: the workshop does not get the request at all.
 */
const LIST: Partial<Record<ServiceRequestDetail['status'], 'new' | 'done' | 'none'>> = {
  requested: 'none',
  needs_routing: 'none',
  rejected: 'none',
  awaiting_workshop: 'new',
  completed: 'done',
  cancelled: 'done',
};

export function serviceJob(start: ServiceRequestDetail) {
  let now = start;
  const next = new Map<string, { then: Partial<ServiceRequestDetail> } | { refusal: Reply }>();
  const sent: { step: string; body: unknown }[] = [];

  const reads = (side: string): Mock[] => [
    {
      method: 'GET',
      path: new RegExp(`^${side}/SR-[^/]+$`),
      schema: ServiceRequestDetailDto,
      reply: () => ({ body: now }),
    },
    {
      method: 'GET',
      path: new RegExp(`^${side}/SR-[^/]+/photos$`),
      schema: ServicePhotosDto,
      reply: () => ({ body: { photos: [], required: false, maxPerStage: 6 } }),
    },
  ];
  const step = (path: RegExp, schema: Mock['schema']): Mock => ({
    method: 'POST',
    path,
    schema,
    reply: ({ path: asked, body }) => {
      const name = asked.split('/').pop() ?? '';
      sent.push({ step: name, body });
      const answer = next.get(name);
      if (!answer) return { status: 501, code: 'NOT_SCRIPTED' };
      if ('refusal' in answer) return answer.refusal;
      now = { ...now, version: now.version + 1, ...answer.then };
      const { status, version, estimate: e, bill } = now;
      return { body: { status, version, revision: e?.revision, totalPaise: bill?.totalPaise } };
    },
  });

  return {
    sent,
    /** Once the screen has sent this step, the API describes the job like this. */
    after(name: string, then: Partial<ServiceRequestDetail>) {
      next.set(name, { then });
    },
    /** The API refuses this step. */
    refuse(name: string, code: string, details?: unknown) {
      next.set(name, { refusal: { status: 409, code, details } });
    },
    /** The other side did something (the customer decided, the workshop revised). */
    becomes(change: Partial<ServiceRequestDetail>) {
      now = { ...now, version: now.version + 1, ...change };
    },
    mocks: [
      {
        method: 'GET',
        path: /^\/workshop\/requests$/,
        schema: ServiceRequestPageDto,
        reply: ({ query }) => ({
          body: {
            items: query.get('view') === (LIST[now.status] ?? 'active') ? [summaryOf(now)] : [],
            nextCursor: null,
          },
        }),
      },
      ...reads('/workshop/requests'),
      ...reads('/service-requests'),
      step(/^\/workshop\/requests\/SR-[^/]+\/estimates$/, EstimateSentDto),
      step(/^\/workshop\/requests\/SR-[^/]+\/bill$/, BillCreatedDto),
      step(/^\/(?:workshop\/requests|service-requests)\/SR-[^/]+\/[a-z-]+$/, ServiceChangedDto),
    ] satisfies Mock[],
  };
}
