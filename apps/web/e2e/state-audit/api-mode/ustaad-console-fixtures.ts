/**
 * Typed fixtures of the Admin → Ustaad community console (spec 23 § 21g, task G2). Every body carries its shared schema,
 * so a fixture that drifts from the API contract fails the case. `ustaad=defaults` is a super admin (all cities),
 * `readonly` a Raipur community manager (moderates, no settings), `error` keeps the console working while the settings
 * call fails; `lists=few|empty` fills or empties every queue and list. Phone numbers never appear (SR-38): the owner
 * link's number is a fake audit value.
 */
import {
  ConsoleCapsDto,
  LegalCasesDto,
  MemberStatsDto,
  ModerationResultDto,
  OwnActionsDto,
  OwnerAttestationQueueDto,
  ReportQueuePageDto,
  ReservedNamesDto,
  StaffMediaUrlDto,
  StaffMemberDetailDto,
  StaffMemberSearchDto,
  ThreadReadDto,
  VerificationQueuePageDto,
} from '@mechdost/shared/ustaad/dto/console';
import {
  ReportDetailDto,
  TakedownCandidatesDto,
  type ReportQueueItem,
} from '@mechdost/shared/ustaad/dto/moderation';
import { UstaadAnalyticsReportDto } from '@mechdost/shared/ustaad/dto/network-analytics';
import { PinnedPostsDto, StaffItemsStatusListDto } from '@mechdost/shared/ustaad/dto/staff-items';
import { MeResponseDto } from '@mechdost/shared/ustaad/dto/members';
import { AdminScopeCities } from '@mechdost/shared/admin-config-api';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';

type Dto<S extends { parse(value: unknown): unknown }> = ReturnType<S['parse']>;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(900 + n).padStart(12, '0')}`;
const few = (c: AuditCase) => (c.state.lists ?? 'few') !== 'empty';
/** A 1x1 PNG served at the staff media URL (the reveal path). */
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const iso = (minutesFromNow: number) => new Date(Date.now() + minutesFromNow * 60_000).toISOString();

const get = <S extends { parse(value: unknown): unknown }>(
  path: RegExp,
  schema: S,
  body: () => NoInfer<Dto<S>>,
): Mock => ({ method: 'GET', path, schema, reply: (): Reply => ({ body: body() }) });

function queue(c: AuditCase, kind: string | null): ReportQueueItem[] {
  if (!few(c)) return [];
  const base = {
    targetId: uuid(1),
    source: 'member',
    status: 'open',
    overdue: false,
    minor: false,
    version: 1,
    cityCode: 'RPR',
    reporterCount: 1,
    banWaiting: false,
    proposedByMe: false,
    decidedByMe: false,
  };
  if (kind === 'held')
    return [
      {
        ...base,
        code: 'UR-RPR-2026-HLDAA2',
        targetType: 'comment',
        reasonCode: 'job_scam',
        source: 'auto_scam',
        clock: 'standard_24h',
        createdAt: iso(-200),
        dueAt: iso(1240),
      },
      {
        ...base,
        code: 'UR-RPR-2026-HLDBB3',
        targetType: 'message',
        reasonCode: 'job_scam',
        source: 'auto_scam',
        clock: 'standard_24h',
        createdAt: iso(-900),
        dueAt: iso(540),
      },
      {
        ...base,
        code: 'UR-RPR-2026-HLDCC4',
        targetType: 'post',
        reasonCode: 'other',
        source: 'auto_word',
        clock: 'standard_24h',
        createdAt: iso(-1500),
        dueAt: iso(-60),
        overdue: true,
      },
    ];
  if (kind === 'appealed')
    return [
      {
        ...base,
        code: 'UR-RPR-2026-APLAA2',
        targetType: 'post',
        reasonCode: 'abuse',
        status: 'appealed',
        clock: 'standard_24h',
        createdAt: iso(-4000),
        dueAt: iso(-2600),
      },
    ];
  return [
    {
      ...base,
      code: 'UR-RPR-2026-MNRAA2',
      targetType: 'member',
      reasonCode: 'minor',
      clock: 'standard_24h',
      createdAt: iso(-30),
      dueAt: iso(1410),
      minor: true,
    },
    {
      ...base,
      code: 'UR-RPR-2026-NCIAA3',
      targetType: 'post',
      reasonCode: 'ncii_impersonation',
      clock: 'intimate_2h',
      createdAt: iso(-80),
      dueAt: iso(40),
    },
    {
      ...base,
      code: 'UR-RPR-2026-ABUAA4',
      targetType: 'answer',
      reasonCode: 'abuse',
      clock: 'standard_24h',
      createdAt: iso(-1300),
      dueAt: iso(140),
      banWaiting: true,
      reporterCount: 3,
    },
    {
      ...base,
      code: 'UR-RPR-2026-SPMAA5',
      targetType: 'comment',
      reasonCode: 'spam',
      clock: 'standard_24h',
      createdAt: iso(-1500),
      dueAt: iso(-60),
      overdue: true,
    },
  ];
}

export function ustaadConsoleMocks(c: AuditCase): Mock[] {
  const cm = c.state.ustaad === 'readonly';
  return [
    get(/^\/admin\/ustaad\/console$/, ConsoleCapsDto, () => ({
      read: true,
      moderate: true,
      verify: true,
      takedown: true,
      settings: !cm,
      analytics: true,
      recognition: false,
      cities: cm ? ['RPR'] : null,
    })),
    {
      method: 'GET',
      path: /^\/admin\/ustaad\/moderation\/reports$/,
      schema: ReportQueuePageDto,
      reply: ({ query }): Reply => ({
        body: { items: queue(c, query.get('queue')), nextCursor: null } satisfies Dto<
          typeof ReportQueuePageDto
        >,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/ustaad\/moderation\/reports\/UR-[A-Z0-9-]+$/,
      schema: ReportDetailDto,
      reply: ({ path }): Reply => {
        const code = path.split('/').pop() ?? '';
        const item = [...queue(c, 'open'), ...queue(c, 'held'), ...queue(c, 'appealed')].find(
          (i) => i.code === code,
        );
        if (!item) return { status: 404, code: 'NOT_FOUND' };
        return {
          body: {
            ...item,
            note: item.source === 'member' ? 'Customer ka number [phone] dikh raha hai photo mein' : null,
            text:
              item.targetType === 'message'
                ? null
                : 'Clutch plate badalne se pehle 500 rupay registration fee bhejo, phir kaam milega.',
            contentStatus: item.source.startsWith('auto_') ? 'held' : 'visible',
            author: {
              memberId: uuid(2),
              handle: 'ramesh_mistri',
              displayName: 'Ramesh Sahu',
              status: 'active',
              restrictedMode: item.minor ? 'minor_report' : 'none',
              activeStrikes: 1,
            },
            mediaIds: item.targetType === 'post' ? [uuid(3), uuid(4)] : [],
            revisions: [],
            pendingBan: item.banWaiting ? { proposalId: uuid(5), days: 30, proposedByMe: false } : null,
            actions:
              item.status === 'appealed'
                ? [{ action: 'remove', reasonCode: 'abuse', days: null, at: iso(-3000) }]
                : [],
          } satisfies Dto<typeof ReportDetailDto>,
        };
      },
    },
    get(/^\/admin\/ustaad\/moderation\/reports\/[^/]+\/media\/[^/]+$/, StaffMediaUrlDto, () => ({
      url: 'http://127.0.0.1:4100/v1/audit-photo.png',
      expiresAt: iso(2),
      kind: 'image',
      mime: 'image/png',
    })),
    {
      method: 'GET',
      path: /^\/audit-photo\.png$/,
      reply: (): Reply => ({ raw: { contentType: 'image/png', base64: PIXEL } }),
    },
    get(/^\/admin\/ustaad\/moderation\/reports\/[^/]+\/thread$/, ThreadReadDto, () => ({
      reportCode: 'UR-RPR-2026-HLDBB3',
      messages: [
        { id: uuid(6), sender: 'suresh_verma', body: 'Kaam chahiye bhai', at: iso(-60), reported: false },
        {
          id: uuid(7),
          sender: 'ramesh_mistri',
          body: 'Pehle registration fee 500 bhejo',
          at: iso(-50),
          reported: true,
        },
      ],
    })),
    {
      method: 'POST',
      path: /^\/admin\/ustaad\/moderation\/reports\/[^/]+\/(act|ban\/confirm|appeal|appeal\/decide)$/,
      schema: ModerationResultDto,
      reply: (): Reply => ({ body: { code: 'UR-RPR-2026-NCIAA3', status: 'actioned' } }),
    },
    get(/^\/admin\/ustaad\/verifications$/, VerificationQueuePageDto, () => ({
      items: few(c)
        ? [
            {
              id: uuid(8),
              memberId: uuid(9),
              requestedLevel: 'pakka' as const,
              grantedLevel: null,
              status: 'in_review' as const,
              proofKinds: ['owner' as const, 'vouch' as const],
              reasonCode: null,
              attestation: 'confirmed' as const,
              vouchesGiven: 2,
              vouchesNeeded: 2,
              createdAt: iso(-3000),
              decidedAt: null,
              version: 3,
              handle: 'dinesh_auto',
              displayName: 'Dinesh Yadav',
              level: 'naya' as const,
              cityCode: 'RPR',
              yearsClaimed: 8,
            },
          ]
        : [],
      next: null,
    })),
    get(/^\/admin\/ustaad\/attestations$/, OwnerAttestationQueueDto, () => ({
      items: few(c)
        ? [
            {
              id: uuid(10),
              memberHandle: 'kamal_bike',
              memberName: 'Kamal Verma',
              sinceYear: 2019,
              linkIssuedAt: null,
              expiresAt: iso(7 * 1440),
            },
          ]
        : [],
    })),
    get(/^\/admin\/ustaad\/members$/, StaffMemberSearchDto, () => ({
      items: few(c)
        ? [
            {
              memberId: uuid(2),
              handle: 'ramesh_mistri',
              displayName: 'Ramesh Sahu',
              level: 'pakka',
              status: 'restricted',
              verificationState: 'verified',
              restrictedMode: 'none',
              cityCode: 'RPR',
              activeStrikes: 2,
            },
          ]
        : [],
    })),
    get(/^\/admin\/ustaad\/member-stats$/, MemberStatsDto, () => ({
      total: few(c) ? 128 : 0,
      joinedToday: few(c) ? 3 : 0,
      joined7d: few(c) ? 19 : 0,
      joined30d: few(c) ? 64 : 0,
      activeWeek: few(c) ? 71 : 0,
      byCity: few(c)
        ? [
            { cityCode: 'RPR', total: 96, joinedToday: 2, joined7d: 14, joined30d: 48, activeWeek: 55 },
            { cityCode: 'BSP', total: 32, joinedToday: 1, joined7d: 5, joined30d: 16, activeWeek: 16 },
          ]
        : [],
    })),
    get(/^\/admin\/ustaad\/moderation\/takedown-items$/, TakedownCandidatesDto, () => ({
      items: few(c)
        ? [
            {
              targetType: 'post' as const,
              targetId: uuid(21),
              snippet: 'Clutch cable badla, call XXXXX for the rate',
              authorHandle: 'ramesh_mistri',
              authorName: 'Ramesh Sahu',
              status: 'visible',
              createdAt: iso(-3 * 1440),
            },
          ]
        : [],
    })),
    get(/^\/admin\/ustaad\/members\/[^/]+$/, StaffMemberDetailDto, () => ({
      memberId: uuid(2),
      handle: 'ramesh_mistri',
      displayName: 'Ramesh Sahu',
      level: 'pakka',
      status: 'restricted',
      verificationState: 'verified',
      restrictedMode: 'none',
      cityCode: 'RPR',
      activeStrikes: 2,
      bannedUntil: null,
      restrictedUntil: iso(5 * 1440),
      joinedAt: iso(-200 * 1440),
      version: 7,
      openReports: 1,
      pendingUnban: null,
      pendingBan: null,
      strikes: [
        { reasonCode: 'spam', status: 'active', at: iso(-2 * 1440) },
        { reasonCode: 'abuse', status: 'active', at: iso(-20 * 1440) },
      ],
      history: [
        {
          action: 'restrict',
          reasonCode: 'spam',
          days: 7,
          targetType: 'member',
          reportCode: 'UR-RPR-2026-STFAA2',
          at: iso(-2 * 1440),
        },
        {
          action: 'warn',
          reasonCode: 'abuse',
          days: null,
          targetType: 'comment',
          reportCode: 'UR-RPR-2026-WRNAA3',
          at: iso(-20 * 1440),
        },
      ],
    })),
    get(/^\/admin\/ustaad\/legal$/, LegalCasesDto, () => ({
      takedowns: few(c)
        ? [
            {
              code: 'UR-RPR-2026-LGLAA2',
              targetType: 'post',
              source: 'legal_order',
              reasonCode: 'other',
              clock: 'legal_3h',
              status: 'actioned',
              dueAt: iso(-1300),
              createdAt: iso(-1480),
              cityCode: 'RPR',
              basis: 'court_order',
            },
          ]
        : [],
      holds: few(c)
        ? [
            {
              id: uuid(11),
              targetType: 'post',
              targetId: uuid(12),
              legalHold: 'legal_order',
              removedAt: iso(-1480),
              files: 2,
              inVault: 2,
            },
          ]
        : [],
    })),
    get(/^\/admin\/ustaad\/reserved-names$/, ReservedNamesDto, () => ({
      names: few(c)
        ? [
            { id: uuid(13), name: 'MechDost', active: true, version: 1 },
            { id: uuid(14), name: 'मैकदोस्त', active: true, version: 1 },
            { id: uuid(15), name: 'Official', active: false, version: 2 },
          ]
        : [],
    })),
    get(/^\/admin\/ustaad\/my-actions$/, OwnActionsDto, () => ({
      items: few(c)
        ? [
            {
              id: '903',
              action: 'ustaad.remove',
              entity: 'ustaad_post',
              reason: 'abuse',
              reportCode: 'UR-RPR-2026-ABUAA4',
              at: iso(-40),
            },
            {
              id: '902',
              action: 'ustaad.media_view',
              entity: 'ustaad_media',
              reason: 'report_review',
              reportCode: 'UR-RPR-2026-NCIAA3',
              at: iso(-45),
            },
            {
              id: '901',
              action: 'ustaad.ban_proposed',
              entity: 'ustaad_report',
              reason: 'abuse',
              reportCode: null,
              at: iso(-300),
            },
          ]
        : [],
      nextCursor: null,
    })),
    // Founder 2026-12-02: pinned/featured posts and network analytics (counts only; handles for a reader).
    get(/^\/admin\/ustaad\/pinned$/, PinnedPostsDto, () => ({
      maxPinned: 3,
      items: few(c)
        ? [
            {
              id: uuid(40),
              cityCode: 'RPR',
              kind: 'text',
              excerpt: 'Brake bleeding ka sahi tarika: pehle sabse door wala wheel',
              authorHandle: 'ramesh_mistri',
              pinned: true,
              pinUntil: iso(3 * 24 * 60),
              featuredUntil: iso(6 * 24 * 60),
              likes: 34,
              comments: 9,
              saves: 12,
              views: 410,
              version: 3,
            },
          ]
        : [],
    })),
    get(/^\/admin\/ustaad\/analytics$/, UstaadAnalyticsReportDto, () => analytics(c)),
  ];
}

function analytics(c: AuditCase): Dto<typeof UstaadAnalyticsReportDto> {
  const on = few(c);
  const days = Array.from({ length: 30 }, (_, i) =>
    new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10),
  );
  const v = (base: number, i: number) => (on ? base + ((i * 7) % 5) : 0);
  return {
    from: days[0] ?? '',
    to: days.at(-1) ?? '',
    rolledUpTo: on ? (days.at(-2) ?? null) : null,
    cities: ['RPR'],
    activeToday: on ? 41 : 0,
    totals: on
      ? {
          posts: 220,
          questions: 96,
          answers: 240,
          comments: 410,
          likes: 1300,
          questions_answered: 81,
          best_answers: 40,
          reports_opened: 18,
          removals: 6,
          members_new: 64,
          active_members: 1150,
        }
      : {},
    firstAnswerMedianMin: on ? 38 : null,
    actionMedianMin: on ? 170 : null,
    membersTotal: on ? 412 : 0,
    activeR7: on ? 160 : 0,
    activeR30: on ? 260 : 0,
    pinnedPosts: on ? 1 : 0,
    featuredPosts: on ? 1 : 0,
    series: days.map((day, i) => ({
      day,
      values: {
        members_new: v(1, i),
        active_members: v(30, i),
        posts: v(6, i),
        questions: v(3, i),
        answers: v(7, i),
        comments: v(12, i),
        likes: v(40, i),
        dms_sent: v(15, i),
        reports_opened: v(0, i),
      },
    })),
    byLevel: on
      ? [
          { key: 'pakka', value: 180 },
          { key: 'naya', value: 150 },
          { key: 'bada', value: 60 },
        ]
      : [],
    bySpeciality: on
      ? [
          { key: 'two_wheeler', value: 240 },
          { key: 'car_suv', value: 120 },
        ]
      : [],
    byPincode: on
      ? [
          { key: '492001', value: 90 },
          { key: '492007', value: 70 },
        ]
      : [],
    topTags: on
      ? [
          { key: 'splendor', value: 40, nameEn: 'Splendor', nameHi: 'स्प्लेंडर' },
          { key: 'clutch', value: 22, nameEn: 'Clutch', nameHi: 'क्लच' },
        ]
      : [],
    reportReasons: on
      ? [
          { key: 'spam', value: 9 },
          { key: 'abuse', value: 5 },
        ]
      : [],
    topContributors: on
      ? [
          { memberId: uuid(50), handle: c.state.ustaad === 'readonly' ? 'ramesh_mistri' : null, izzat: 120 },
          { memberId: null, handle: null, izzat: 95 },
        ]
      : [],
    retention: {
      cohortMembers: on ? 64 : 0,
      d1Bp: on ? 4200 : null,
      d7Bp: on ? 2600 : null,
      d30Bp: on ? 1500 : null,
    },
  };
}

/**
 * A staff reader (founder 2026-12-03, Q-U-STAFF1): staff with `ustaad:read`/`ustaad:moderate` and no membership. The
 * API answers `staffReadOnly`; the web then refuses every member call that is not a read before it goes out, so any
 * write or own-list request in these cases would show up as an unmocked call (the case fails).
 */
/** The read-only note's city picker (Q-U-STAFF2): an all-cities staff reader with two cities. */
export function ustaadStaffReaderCitiesMock(): Mock {
  return {
    method: 'GET',
    path: /^\/admin\/scope\/cities$/,
    schema: AdminScopeCities,
    reply: (): Reply => ({
      body: {
        all: true,
        cities: [
          { code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' },
          { code: 'BLP', name: 'Bilaspur', nameHi: 'बिलासपुर' },
        ],
      } satisfies Dto<typeof AdminScopeCities>,
    }),
  };
}

export function ustaadStaffReaderMeMock(): Mock {
  return get(/^\/ustaad\/me$/, MeResponseDto, () => ({
    member: null,
    staffPreview: true,
    staffReadOnly: true,
  }));
}

/**
 * A staff session browsing the network (founder 2026-12-02): the caps call and the item status of the staff panel
 * (two open reports, never who). Members never call these: a member case that did would fail as an unmocked call.
 */
export function ustaadStaffViewMocks(): Mock[] {
  return [
    get(/^\/admin\/ustaad\/console$/, ConsoleCapsDto, () => ({
      read: true,
      moderate: true,
      verify: false,
      takedown: false,
      settings: false,
      analytics: true,
      recognition: false,
      cities: ['RPR'],
    })),
    {
      method: 'POST',
      path: /^\/admin\/ustaad\/items\/status$/,
      schema: StaffItemsStatusListDto,
      reply: ({ body }): Reply => {
        const items = (body as { items?: { targetType: 'post'; targetId: string }[] } | null)?.items ?? [];
        return {
          body: {
            items: items.map((i) => ({
              targetType: i.targetType,
              targetId: i.targetId,
              openReports: 2,
              reportCode: 'UR-RPR-2026-SPMAA5',
              pinned: false,
              pinUntil: null,
              featuredUntil: null,
              version: 3,
            })),
          } satisfies Dto<typeof StaffItemsStatusListDto>,
        };
      },
    },
  ];
}
