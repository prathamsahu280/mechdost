/**
 * Typed fixtures of the Campaigns audit row (founder 2026-12-25): Admin → Notifications → Campaigns (`API-ADM-CAMPAIGNS`, `view=` empty,
 * list, error, new, or one campaign in one of its states; long names and big counts as the stress state). Every body is checked with the
 * shared schemas, and a phone number in any of them would be a bug of the API.
 */
import {
  CampaignDetailDto,
  CampaignListDto,
  CampaignResultsDto,
  type CampaignDetail,
  type CampaignSummary,
} from '@mechdost/shared/admin-campaigns-api';
import wordsEn from '../../../../../packages/shared/src/notify-templates/en.json' with { type: 'json' };
import wordsHi from '../../../../../packages/shared/src/notify-templates/hi.json' with { type: 'json' };
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';

const TEMPLATE = 'outreach.mechanic_invite';
const id = (n: number) => `0199f3a2-0000-7000-8000-00000000000${String(n)}`;
export const CAMPAIGN_STATES = ['draft', 'ready', 'sending', 'paused', 'done', 'stopped'] as const;
export type CampaignState = (typeof CAMPAIGN_STATES)[number];
/** The campaign that is in this state (`view=` of the audit row). */
export const campaignId = (view: string): string => id(CAMPAIGN_STATES.findIndex((s) => s === view) + 1);
const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();

/**
 * The messages as `campaignMessage` (`@mechdost/shared/whatsapp-meta`) makes them. Playwright cannot load that file (it imports JSON
 * without saying so), so they stand here again; `test/admin-campaigns.test.ts` holds them to the real ones.
 */
const SITE = 'https://mechdost.com';
const TAGS = 'utm_source=whatsapp&utm_medium=message&utm_campaign=';
export const MESSAGES = {
  invite: {
    en: null,
    hi: {
      image: `${SITE}/wa/outreach/mechanic-network-hi.png`,
      body: wordsHi.outreach.mechanic_invite,
      footer: 'STOP लिखकर भेजें, फिर संदेश नहीं आएगा',
      button: {
        label: 'अभी जुड़ें',
        url: `${SITE}/hi/partners/apply/mechanic?${TAGS}mechanic-invite`,
      },
    },
  },
  launch: {
    en: {
      image: `${SITE}/wa/offers/launch-en.png`,
      body: wordsEn.offer.launch,
      footer: 'Reply STOP to stop offers',
      button: { label: 'Shop now', url: `${SITE}/shop?${TAGS}launch-offer` },
    },
    hi: {
      image: `${SITE}/wa/offers/launch-hi.png`,
      body: wordsHi.offer.launch,
      footer: 'ऑफ़र बंद करने के लिए STOP लिखें',
      button: { label: 'अभी ख़रीदें', url: `${SITE}/hi/shop?${TAGS}launch-offer` },
    },
  },
};

const NOTHING = {
  total: 0,
  pending: 0,
  queued: 0,
  sent: 0,
  delivered: 0,
  read: 0,
  failed: 0,
  notOnWhatsApp: 0,
  optedOut: 0,
  skipped: 0,
};
const COUNTS: Record<CampaignState, CampaignSummary['counts']> = {
  draft: NOTHING,
  ready: { ...NOTHING, total: 1_602, pending: 1_602 },
  sending: {
    total: 1_602,
    pending: 1_252,
    queued: 38,
    sent: 296,
    delivered: 281,
    read: 164,
    failed: 3,
    notOnWhatsApp: 6,
    optedOut: 4,
    skipped: 3,
  },
  paused: {
    total: 1_602,
    pending: 1_452,
    queued: 0,
    sent: 134,
    delivered: 120,
    read: 61,
    failed: 11,
    notOnWhatsApp: 3,
    optedOut: 2,
    skipped: 0,
  },
  done: {
    total: 1_602,
    pending: 0,
    queued: 0,
    sent: 1_500,
    delivered: 1_461,
    read: 902,
    failed: 18,
    notOnWhatsApp: 60,
    optedOut: 19,
    skipped: 24,
  },
  stopped: {
    total: 1_602,
    pending: 0,
    queued: 0,
    sent: 50,
    delivered: 48,
    read: 20,
    failed: 1,
    notOnWhatsApp: 0,
    optedOut: 1,
    skipped: 1_551,
  },
};

export function campaignBody(
  state: CampaignState,
  opts: { long?: boolean; approved?: boolean; version?: number } = {},
): CampaignDetail {
  const { long = false, approved = true, version = 4 } = opts;
  const k = long ? 1_234 : 1;
  const counts = Object.fromEntries(
    Object.entries(COUNTS[state]).map(([name, n]) => [name, n * k]),
  ) as CampaignSummary['counts'];
  const started = !['draft', 'ready'].includes(state);
  const ended = state === 'done' || state === 'stopped';
  const reason = state === 'paused' ? 'failed_share' : state === 'stopped' ? 'template_paused' : null;
  return {
    id: id(CAMPAIGN_STATES.indexOf(state) + 1),
    key: `mechanic-invite-${String(CAMPAIGN_STATES.indexOf(state) + 1)}`,
    title: long
      ? 'Invite to every mechanic of Raipur, Durg and Bilaspur who gave us a number in Dec'
      : `Invite to mechanics, ${state}`,
    template: TEMPLATE,
    audience: 'imported_list',
    language: 'hi',
    status: state,
    reason,
    counts,
    startedAt: started ? at(5) : null,
    endedAt: ended ? at(1) : null,
    createdAt: at(30),
    version,
    consentBasis: 'number_given_to_us',
    consentNote: 'They gave them to us',
    batchSize: 150,
    windowFromHour: 10,
    windowToHour: 19,
    skipDates: ['2027-01-26'],
    templateValues: {},
    templateStatus: { en: 'missing', hi: approved ? 'approved' : 'pending' },
    message: MESSAGES.invite,
    lastDay: '2027-01-05',
    startProblems: state === 'draft' ? ['no_list'] : approved || ended ? [] : ['template_not_approved'],
    lastBatchAt: started ? at(1) : null,
    nextBatchAt: state === 'sending' ? at(-1) : null,
    held: null,
    plan: started
      ? {
          dailyLimit: 250,
          perDay: 175,
          days: Math.ceil(counts.pending / 175),
          until: '2027-01-04',
          unreached: 0,
        }
      : { dailyLimit: 250, perDay: 175, days: 11, until: '2027-01-07', unreached: 262 },
    estimatePaise: Math.round((counts.pending + counts.queued + counts.sent + counts.failed) * 86.31),
    priceMillipaise: 86_310,
    failures: started
      ? [
          ...(counts.failed > 2 ? [{ reason: 'meta_131049', count: counts.failed - 2 }] : []),
          { reason: 'send_unknown', count: 1 },
          { reason: 'meta_131000', count: 1 },
        ]
      : [],
    skips:
      counts.skipped > 0
        ? [{ reason: ended ? 'campaign_stopped' : 'has_account', count: counts.skipped }]
        : [],
    events: [
      ...(reason
        ? [
            event(9, {
              kind: 'moved',
              to: ended ? 'stopped' : 'paused',
              reason,
              detail: 'meta_131049',
              system: true,
            }),
          ]
        : []),
      ...(started
        ? [
            event(8, { kind: 'batch_queued', batch: 2, count: 150, system: true }),
            event(7, { kind: 'batch_queued', batch: 1, count: 50, system: true }),
            event(6, { kind: 'moved', to: 'sending', by: 'Asha Verma' }),
            event(5, { kind: 'test_sent', by: null }),
          ]
        : []),
      ...(state === 'draft' ? [] : [event(4, { kind: 'moved', to: 'ready', system: true })]),
      ...(state === 'draft' ? [] : [event(3, { kind: 'list_built', count: 1_602 * k, system: true })]),
      event(1, { kind: 'created', to: 'draft', by: 'Asha Verma' }),
    ],
    createdBy: 'Asha Verma',
    startedBy: started ? 'Asha Verma' : null,
    keepDays: 30,
    listDeletedAt: null,
  };
}
/** The launch offer for customers who agreed: two languages, a handful of people, and those who ordered before left out. */
export function launchBody(state: 'draft' | 'ready'): CampaignDetail {
  const made = state === 'ready';
  return {
    ...campaignBody(state),
    key: 'launch-offer-1',
    title: 'Launch offer to customers',
    template: 'offer.launch',
    audience: 'consenting_customers',
    language: 'en',
    counts: made ? { ...NOTHING, total: 24, pending: 17, skipped: 7 } : NOTHING,
    consentBasis: 'marketing_consent',
    consentNote: 'They agreed to offers in their account',
    skipDates: [],
    templateStatus: { en: 'approved', hi: 'approved' },
    message: MESSAGES.launch,
    startProblems: made ? [] : ['no_list'],
    plan: made
      ? { dailyLimit: 250, perDay: 175, days: 1, until: '2026-12-27', unreached: 0 }
      : { dailyLimit: 250, perDay: 175, days: 0, until: null, unreached: 0 },
    estimatePaise: made ? Math.round(17 * 86.31) : 0,
    skips: made ? [{ reason: 'ordered_before', count: 7 }] : [],
    events: [
      ...(made ? [event(3, { kind: 'list_built', count: 17, by: 'Asha Verma' })] : []),
      event(1, { kind: 'created', to: 'draft', by: 'Asha Verma' }),
    ],
  };
}
function event(
  n: number,
  e: Partial<CampaignDetail['events'][number]> & Pick<CampaignDetail['events'][number], 'kind'>,
): CampaignDetail['events'][number] {
  return {
    id: `0199f3a2-0000-7000-8000-0000000001${String(n).padStart(2, '0')}`,
    to: null,
    reason: null,
    detail: null,
    batch: null,
    count: null,
    at: at(12 - n),
    by: null,
    system: false,
    ...e,
  };
}

const summaryOf = (d: CampaignDetail): CampaignSummary => {
  const { id, key, title, template, audience, language, status, reason, counts } = d;
  const { startedAt, endedAt, createdAt, version } = d;
  return {
    id,
    key,
    title,
    template,
    audience,
    language,
    status,
    reason,
    counts,
    startedAt,
    endedAt,
    createdAt,
    version,
  };
};

export const campaignListBody = (states: readonly CampaignState[], long = false) => ({
  items: states.map((s) => summaryOf(campaignBody(s, { long }))),
  templates: [
    {
      key: TEMPLATE,
      audiences: ['imported_list' as const],
      params: [],
      languages: ['hi' as const],
      status: { en: 'missing', hi: 'approved' },
    },
    {
      key: 'offer.launch',
      audiences: ['consenting_customers' as const],
      params: [],
      languages: ['en' as const, 'hi' as const],
      status: { en: 'approved', hi: 'approved' },
    },
    {
      key: 'offer.launch_parts',
      audiences: ['consenting_customers' as const],
      params: [],
      languages: ['hi' as const],
      status: { en: 'missing', hi: 'pending' },
    },
  ],
  defaults: { batchSize: 150, windowFromHour: 10, windowToHour: 19 },
});

export const campaignResultsBody = (states: readonly CampaignState[]) => ({
  from: '2026-12-20',
  items: states
    .filter((s) => !['draft', 'ready'].includes(s))
    .map((s, i) => ({
      id: campaignBody(s).id,
      visits: 120 + i,
      visitors: 111,
      signUps: 34,
      mechanicApplications: 21,
      orders: 0,
    })),
});

const OWNER = ['customers:read_pii', 'notifications:manage'];

/** `/me` of an owner, or of somebody who may only edit the texts: then the tab is not there. */
export const campaignStaff = (locale: string, owner = true): Mock => ({
  method: 'GET',
  path: /^\/me$/,
  reply: () => {
    const permissions = owner ? OWNER : ['notifications:manage'];
    return {
      body: {
        id: 'u-audit',
        name: 'Audit User',
        phone: '+919876543210',
        email: 'audit@example.com',
        emailVerified: true,
        language: locale,
        version: 1,
        roles: [{ role: owner ? 'super_admin' : 'marketing', shopId: null, workshopId: null }],
        permissions,
        allCitiesPermissions: permissions,
      },
    };
  },
});

export function campaignsMocks(c: AuditCase): Mock[] {
  const view = c.state.view ?? 'list';
  const long = c.state.stress === 'long-text';
  const states = view === 'empty' ? [] : CAMPAIGN_STATES;
  return [
    campaignStaff(c.locale),
    {
      method: 'GET',
      path: /^\/admin\/campaigns$/,
      schema: CampaignListDto,
      reply: (): Reply =>
        view === 'error' ? { status: 500, code: 'INTERNAL' } : { body: campaignListBody(states, long) },
    },
    {
      method: 'GET',
      path: /^\/admin\/campaigns\/results$/,
      schema: CampaignResultsDto,
      reply: () => ({ body: campaignResultsBody(states) }),
    },
    {
      method: 'GET',
      path: /^\/admin\/campaigns\/0199f3a2-[0-9a-f-]+$/,
      schema: CampaignDetailDto,
      reply: ({ path }) => ({
        body: campaignBody(CAMPAIGN_STATES[Number(path.slice(-1)) - 1] ?? 'draft', { long }),
      }),
    },
  ];
}
