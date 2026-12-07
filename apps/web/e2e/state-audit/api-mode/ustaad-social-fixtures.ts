/**
 * Typed fixtures of the Mechanic Network home feed, member profile and my-card screens (spec 23 § 21i-L, batch G) for
 * the API-mode audit. Every body carries the shared schema the screen parses with, so a fixture that drifts from the
 * API contract fails the case (hard rule 4). Sample names only; no phone numbers or real people.
 *
 * Row states: Feed `feed=loading|empty|kinds|held-own|expired|error|not-member|staff`, `tab`, `counts=shown|hidden`,
 * `promo=none|served|hidden` (hidden = the page set-up in `hooks.ts` presses "Hide this" and a reason);
 * Profile `profile=other|mine|following|requested|incoming|connected|muted|gone`, `counts`; Me
 * `card=chhotu|pending|pakka|master|no-badges|error`; every row `stress=long-text` for long en and hi names.
 * The "New posts" pill needs a 90 s poll and is not reachable in a shot (the fresh call answers 0).
 */
import { ComposeLimitsDto, FeedFreshDto, FeedPageDto } from '@mechdost/shared/ustaad/dto/feed';
import { BestAnswersPageDto } from '@mechdost/shared/ustaad/dto/qa';
import { DiscoverTagsDto } from '@mechdost/shared/ustaad/dto/discover';
import type { PostView, StoryRing } from '@mechdost/shared/ustaad/dto/feed';
import { MeResponseDto } from '@mechdost/shared/ustaad/dto/members';
import { PromotionClickResultDto, ServePromotionResultDto } from '@mechdost/shared/ustaad/dto/promotions';
import {
  JobsResponse,
  PromotionHiddenResponse,
  QuestionListResponse,
  SignedUrlResponse,
  StoryRingsResponse,
} from '@mechdost/shared/ustaad/dto/responses';
import { ProfileViewDto } from '@mechdost/shared/ustaad/dto/social';
import { MyCardDto } from '@mechdost/shared/ustaad/dto/verification';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';
import { samplePdf } from '../../../src/lib/ustaad/sample-pdf.ts';
import { AUDIT_API_ORIGIN } from './session.ts';
import {
  failed,
  get,
  group,
  iso,
  jobs as memberJobs,
  LONG_EN,
  LONG_HI,
  long,
  MEMBER,
  meMember,
  type Out,
  uuid,
} from './ustaad-member-fixtures.ts';

/** A 1x1 PNG: every post photo, thumbnail and avatar request answers with it. */
export const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

export const mediaMocks = (): Mock[] => [
  get(/^\/ustaad\/media\/[^/]+\/url$/, SignedUrlResponse, () => ({
    body: {
      url: `${AUDIT_API_ORIGIN}/v1/ustaad/media/pixel`,
      expiresAt: iso(-10),
    } satisfies Out<typeof SignedUrlResponse>,
  })),
  {
    method: 'GET',
    path: /^\/ustaad\/media\/pixel$/,
    reply: (): Reply => ({ raw: { contentType: 'image/png', base64: PIXEL } }),
  },
  // In-app PDF viewer (2026-11-30): the bytes of a labelled 3-page sample PDF.
  {
    method: 'GET',
    path: /^\/ustaad\/media\/[^/]+\/pdf$/,
    reply: (): Reply => ({
      raw: {
        contentType: 'application/octet-stream',
        base64: Buffer.from(samplePdf('MechDost sample PDF', 3)).toString('base64'),
      },
    }),
  },
];

export const name = (c: AuditCase, en: string) => (long(c) ? `${en} ${LONG_EN}` : en);
export const nameHi = (c: AuditCase, hi: string) => (long(c) ? `${hi} ${LONG_HI}` : hi);

type Author = PostView['author'];
export const author = (c: AuditCase, n: number, en: string, hi: string, level = 'pakka'): Author => ({
  id: uuid(300 + n),
  handle: `member_${String(n)}`,
  displayName: name(c, en),
  displayNameHi: nameHi(c, hi),
  level,
  track: 'ustaad',
  official: false,
  // Optional profile photo (2026-12-01): the `photo` axis puts one on every author; the media URL answers a pixel.
  photoMediaId: c.state.photo === 'set' ? uuid(950 + n) : null,
  // The post header (approved prototype 2026-11-30): verified tick and "5 h · area".
  verified: level !== 'apprentice',
  areaLabel: long(c) ? `Golbazar ${LONG_EN}` : 'Golbazar',
  areaLabelHi: long(c) ? `गोलबाज़ार ${LONG_HI}` : 'गोलबाज़ार',
});

const stat = (c: AuditCase, likes: number) => ({
  likes: c.state.counts === 'hidden' ? null : likes,
  useful: 2,
  comments: 3,
  saves: null,
});

let seq = 0;
export function post(c: AuditCase, a: Author, over: Partial<PostView>): PostView {
  seq += 1;
  return {
    id: uuid(400 + seq),
    kind: 'text',
    template: null,
    contentType: 'ugc',
    body: null,
    bodyOriginal: null,
    correction: 'none',
    fix: null,
    segmentCode: 'two_wheeler',
    vehicleModelId: null,
    link: null,
    media: [],
    poll: null,
    tags: [{ slug: 'battery', nameEn: 'Battery', nameHi: 'बैटरी', group: 'work' }],
    counts: stat(c, 12),
    likedByMe: false,
    usefulByMe: false,
    // The social-proof line ("Ramesh Verma and 1 other found it kaam ka"): the first two of the useful marks are named.
    usefulBy: [
      { id: uuid(901), displayName: 'Ramesh Verma', displayNameHi: 'रमेश वर्मा', photoMediaId: null },
      { id: uuid(902), displayName: 'Imran Khan', displayNameHi: 'इमरान ख़ान', photoMediaId: null },
    ],
    savedByMe: false,
    mine: false,
    status: 'published',
    author: a,
    createdAt: iso(90),
    expiresAt: null,
    ...over,
  };
}

export const medium = (kind: string, n: number, over: Partial<PostView['media'][number]> = {}) => ({
  mediaId: uuid(500 + n),
  kind,
  role: null,
  position: 0,
  durationMs: kind === 'audio' || kind === 'video' ? 42_000 : null,
  width: kind === 'image' || kind === 'video' ? 1080 : null,
  height: kind === 'image' || kind === 'video' ? 1350 : null,
  bytes: 480_000,
  lqip: null,
  ...over,
});

/** One post of every kind, in the order the feed shows them. */
function kinds(c: AuditCase): PostView[] {
  const a = author(c, 1, 'Suresh Verma', 'सुरेश वर्मा');
  const b = author(c, 2, 'Imran Khan', 'इमरान खान', 'master');
  const text = name(c, 'Cleaned the carburettor and the idle is smooth again');
  return [
    post(c, a, { kind: 'text', body: text }),
    post(c, b, {
      kind: 'voice',
      body: 'Listen to this knocking sound',
      media: [medium('audio', 1, { summary: 'Knocking from the left side at idle' })],
    }),
    post(c, a, {
      kind: 'video',
      body: 'Changing a chain sprocket in two minutes',
      media: [
        medium('video', 2, {
          captionsLang: 'en',
          captionsVtt: 'WEBVTT\n\n00:00.000 --> 00:02.000\nFirst, loosen the nut.',
        }),
      ],
    }),
    post(c, b, {
      kind: 'photo',
      body: 'Worn brake pads, replace at this level',
      media: [medium('image', 3)],
    }),
    post(c, a, {
      kind: 'poll',
      body: 'Which engine oil do you use for a Splendor?',
      poll: {
        id: uuid(600),
        closesAt: iso(-60 * 20),
        closed: false,
        options: [
          { id: uuid(601), label: '10W-30', votes: 8 },
          { id: uuid(602), label: '20W-40', votes: 5 },
        ],
        myOptionId: null,
      },
    }),
    post(c, b, {
      kind: 'link',
      body: 'Official service manual',
      link: {
        url: 'https://www.example.com/manual',
        host: 'example.com',
        preview: { title: 'Service manual', description: 'Torque values and intervals' },
      },
    }),
    post(c, a, {
      kind: 'link',
      body: 'How a clutch cable is adjusted',
      link: {
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        host: 'youtube.com',
        preview: null,
        video: {
          provider: 'youtube',
          videoId: 'dQw4w9WgXcQ',
          startS: 0,
          title: 'Clutch cable adjustment',
          author: 'Garage Guru',
        },
      },
    }),
    post(c, b, {
      kind: 'text',
      template: 'fix_log',
      body: null,
      fix: {
        symptom: name(c, 'Activa does not start in the morning'),
        cause: 'Weak battery terminal',
        fix: 'Cleaned the terminals and tightened them',
      },
    }),
    post(c, a, { kind: 'text', template: 'tip', body: 'Check the tyre pressure when the tyres are cold.' }),
    post(c, b, {
      kind: 'photo',
      template: 'before_after',
      body: 'Radiator flushed',
      media: [
        medium('image', 4, { role: 'before', position: 0 }),
        medium('image', 5, { role: 'after', position: 1 }),
      ],
    }),
    post(c, a, { kind: 'document', body: 'Wiring diagram (PDF)', media: [medium('document', 6)] }),
  ];
}

const heldOwn = (c: AuditCase): PostView[] => [
  post(
    c,
    { ...author(c, 9, 'Ramesh Sahu', 'रमेश साहू', 'apprentice'), id: MEMBER.id, handle: MEMBER.handle },
    {
      kind: 'text',
      body: name(c, 'My first post about a clutch plate'),
      status: 'held',
      mine: true,
    },
  ),
  ...kinds(c).slice(0, 2),
];

function feedItems(c: AuditCase): PostView[] {
  seq = 0;
  switch (c.state.feed) {
    case 'empty':
      return [];
    case 'held-own':
      return heldOwn(c);
    case 'pinned':
      // Founder 2026-12-02: the first post pinned by MechDost and featured, the second featured only.
      return kinds(c).map((p, i) =>
        i === 0 ? { ...p, pinned: true, featured: true } : i === 1 ? { ...p, featured: true } : p,
      );
    case undefined:
    default:
      return kinds(c);
  }
}

const rings = (c: AuditCase): StoryRing[] => {
  if (c.state.feed === 'empty') return [];
  const story = (n: number) => ({
    id: uuid(700 + n),
    body: n === 1 ? 'Open till 8 pm today' : null,
    media: [medium('image', 10 + n)],
    seen: false,
    seenBy: null,
    createdAt: iso(120),
    expiresAt: iso(-60 * 20),
  });
  return [
    { author: author(c, 1, 'Suresh Verma', 'सुरेश वर्मा'), mine: false, allSeen: false, stories: [story(1)] },
    {
      author: author(c, 2, 'Imran Khan', 'इमरान खान', 'master'),
      mine: false,
      allSeen: true,
      stories: [{ ...story(2), seen: true }],
    },
  ];
};

const promotion = (c: AuditCase): Out<typeof ServePromotionResultDto> => ({
  promotion:
    c.state.promo === 'none'
      ? null
      : {
          id: uuid(800),
          slot: 'feed',
          label: { en: 'Sponsored', hi: 'प्रायोजित' },
          titleEn: 'Genuine batteries, delivered',
          titleHi: 'असली बैटरी, घर तक',
          bodyEn: 'Order a battery on MechDost and we fit it for free.',
          bodyHi: 'मैकेनिकदोस्त पर बैटरी मँगाएँ, लगवाना मुफ़्त।',
          // A category is `/shop?category=…` (`/shop/<slug>` is a product page: the old link prefetched a 404).
          href: '/shop?category=batteries',
          // `ustaad.promo.every_n` (≥ 8): a shorter page shows the card after its last post.
          afterPosts: 8,
        },
});

const meNone = (): Mock =>
  get(/^\/ustaad\/me$/, MeResponseDto, () => ({
    body: { member: null, staffPreview: false } satisfies Out<typeof MeResponseDto>,
  }));

/** Staff without a membership (founder 2026-12-03): the API's staff preview answer, one staff card, never "Join now". */
const meStaff = (): Mock =>
  get(/^\/ustaad\/me$/, MeResponseDto, () => ({
    body: { member: null, staffPreview: true } satisfies Out<typeof MeResponseDto>,
  }));

function feedGate(): Mock {
  return {
    method: 'GET',
    path: /^\/ustaad\/me$/,
    schema: MeResponseDto,
    reply: (ctx) =>
      ctx.c.state.feed === 'not-member'
        ? meNone().reply(ctx)
        : ctx.c.state.feed === 'staff'
          ? meStaff().reply(ctx)
          : meMember().reply(ctx),
  };
}

/** Home redesign (2026-11-30): one question waiting near me (Hindi on /hi), or none. */
function waitingQuestions(c: AuditCase): Out<typeof QuestionListResponse> {
  if (c.state.waiting !== 'one') return { items: [], nextCursor: null };
  const hi = c.locale === 'hi';
  const words = hi
    ? 'एक्टिवा 6G पिकअप पर झटका मारती है, बेल्ट नया है। और क्या जाँचूँ?'
    : 'Activa 6G jerks on pickup, the belt is new. What else should I check?';
  return {
    items: [
      {
        id: uuid(301),
        code: 'UQ-RPR-2026-7K3QWX',
        title: long(c) ? `${words} ${hi ? LONG_HI : LONG_EN}` : words,
        hasVoice: true,
        segmentCode: null,
        workCode: null,
        safetyTag: null,
        status: 'open',
        answers: 0,
        asker: {
          id: uuid(302),
          handle: 'sonu_rpr',
          displayName: 'Sonu Verma',
          displayNameHi: 'सोनू वर्मा',
          level: 'chhotu',
          track: 'mechanic',
        },
        mine: false,
        savedByMe: false,
        createdAt: iso(18),
      },
    ],
    nextCursor: null,
  };
}

export function ustaadFeedMocks(): Mock[] {
  // How many times the For you snapshot was asked: the first ask is "expired", then it works. The count lives in this
  // closure, so it belongs to one page install (one test attempt) and a Playwright retry starts again at zero.
  let asked = 0;
  return [
    // The gate: a visitor who has not joined sees the join screen, never the feed.
    feedGate(),
    ...mediaMocks(),
    get(/^\/ustaad\/stories$/, StoryRingsResponse, (c) => ({
      body: { rings: rings(c) } satisfies Out<typeof StoryRingsResponse>,
    })),
    get(/^\/ustaad\/feed$/, FeedPageDto, (c) => {
      if (c.state.feed === 'error') return failed();
      if (c.state.feed === 'expired') {
        asked += 1;
        if (asked === 1) return { status: 410, code: 'USTAAD_FEED_EXPIRED' };
      }
      const body = { items: feedItems(c), nextCursor: null } satisfies Out<typeof FeedPageDto>;
      return c.state.feed === 'loading' ? { body, delayMs: 15_000 } : { body };
    }),
    get(/^\/ustaad\/questions$/, QuestionListResponse, (c) => ({ body: waitingQuestions(c) })),
    // Home tile counts (founder bug 2026-11-30: a count on the Jobs tile broke the one-line row): with a waiting
    // question both the Ask and the Jobs tiles show a count, so the alignment checks cover tiles with and without one.
    get(/^\/ustaad\/jobs$/, JobsResponse, (c) => ({
      body: {
        items:
          c.state.waiting === 'one'
            ? memberJobs({ ...c, state: { ...c.state, list: 'items' } }).slice(0, 1)
            : [],
        next: null,
      } satisfies Out<typeof JobsResponse>,
    })),
    // Trending tags (2026-11-30): the phone strip and the desktop rail card; empty keeps the strip height with one line.
    get(/^\/ustaad\/discover\/trending-tags$/, DiscoverTagsDto, (c) => ({
      body: {
        items:
          c.state.trending === 'none'
            ? []
            : [
                { slug: 'battery', nameEn: name(c, 'Battery'), nameHi: 'बैटरी', uses: 9 },
                { slug: 'activa_6g', nameEn: 'Activa 6G', nameHi: 'Activa 6G', uses: 7 },
                { slug: 'self_start', nameEn: 'Self start', nameHi: 'सेल्फ़ स्टार्ट', uses: 5 },
                { slug: 'clutch_plate', nameEn: 'Clutch plate', nameHi: 'क्लच प्लेट', uses: 4 },
              ],
      } satisfies Out<typeof DiscoverTagsDto>,
    })),
    get(/^\/ustaad\/feed\/fresh$/, FeedFreshDto, () => ({
      body: { count: 0 } satisfies Out<typeof FeedFreshDto>,
    })),
    // The empty feed asks what a first post earns (founder 2026-12-08): the reward line shows the admin number.
    get(/^\/ustaad\/feed\/limits$/, ComposeLimitsDto, () => ({
      body: { maxPhotos: 6, stories: 'open', canWrite: true, firstPostReward: 50 } satisfies Out<
        typeof ComposeLimitsDto
      >,
    })),
    get(/^\/ustaad\/promotions$/, ServePromotionResultDto, (c) => ({ body: promotion(c) })),
    {
      method: 'POST',
      path: /^\/ustaad\/promotions\/[^/]+\/hide$/,
      schema: PromotionHiddenResponse,
      reply: (): Reply => ({ body: { hidden: true } satisfies Out<typeof PromotionHiddenResponse> }),
    },
    {
      method: 'POST',
      path: /^\/ustaad\/promotions\/[^/]+\/click$/,
      schema: PromotionClickResultDto,
      reply: (): Reply => ({ body: { href: '/shop?category=batteries' } }),
    },
  ];
}

// ── Profile ───────────────────────────────────────────────────────────────────────────────────────────────────

type Relationship = NonNullable<Out<typeof ProfileViewDto>['relationship']>;

function relationship(c: AuditCase): Relationship | null {
  const p = String(c.state.profile);
  if (p === 'mine') return null;
  const connection = (status: 'requested' | 'accepted', mine: boolean) => ({ id: uuid(900), status, mine });
  return {
    following: p === 'following' || p === 'connected',
    followsMe: p === 'connected' || p === 'incoming',
    connection:
      p === 'requested'
        ? connection('requested', true)
        : p === 'incoming'
          ? connection('requested', false)
          : p === 'connected'
            ? connection('accepted', false)
            : null,
    blocked: false,
    muted: p === 'muted',
    threadId: p === 'connected' ? uuid(901) : null,
  };
}

function profile(c: AuditCase): Out<typeof ProfileViewDto> {
  const mine = c.state.profile === 'mine';
  const verified = ['following', 'connected', 'mine'].includes(String(c.state.profile));
  const hidden = c.state.counts === 'hidden';
  return {
    member: {
      id: mine ? MEMBER.id : uuid(950),
      handle: mine ? MEMBER.handle : 'somebody',
      displayName: name(c, 'Suresh Verma'),
      displayNameHi: nameHi(c, 'सुरेश वर्मा'),
      track: 'ustaad',
      level: verified ? 'pakka' : 'naya',
      verified,
      official: false,
      areaLabel: name(c, 'Telibandha'),
      areaLabelHi: nameHi(c, 'तेलीबांधा'),
      photoMediaId: null,
    },
    mine,
    specialities: ['two_wheeler', 'battery'],
    followers: hidden ? null : 128,
    following: hidden ? null : 36,
    posts: 14,
    helpfulAnswers: 41,
    bestAnswers: 9,
    // Redesign 2026-11-30: Izzat and held medals on the ID card (a new member has none).
    izzat: verified ? 1240 : 12,
    medals: verified
      ? [
          {
            code: 'founding_ustaad',
            icon: 'star',
            kind: 'fun',
            nameEn: 'Founding Ustaad',
            nameHi: 'संस्थापक उस्ताद',
          },
          { code: 'pehla_jawab', icon: 'reply', kind: 'fun', nameEn: 'Pehla jawab', nameHi: 'पहला जवाब' },
          {
            code: 'battery_expert',
            icon: 'battery',
            kind: 'speciality',
            nameEn: 'Battery expert',
            nameHi: 'बैटरी एक्सपर्ट',
          },
        ]
      : [],
    relationship: relationship(c),
  };
}

export function ustaadProfileMocks(): Mock[] {
  return [
    meMember(),
    ...mediaMocks(),
    get(/^\/ustaad\/profiles\/[^/]+$/, ProfileViewDto, (c) =>
      c.state.profile === 'gone' ? { status: 404, code: 'NOT_FOUND' } : { body: profile(c) },
    ),
    get(/^\/ustaad\/members\/[^/]+\/posts$/, FeedPageDto, (c) => {
      seq = 0;
      const a = author(c, 1, 'Suresh Verma', 'सुरेश वर्मा');
      return {
        body: {
          items: [
            post(c, a, { body: name(c, 'Cleaned the carburettor and the idle is smooth again') }),
            post(c, a, { kind: 'photo', body: 'Worn brake pads', media: [medium('image', 3)] }),
          ],
          nextCursor: null,
        } satisfies Out<typeof FeedPageDto>,
      };
    }),
    // Profile "Best answers" tab (2026-11-30): two real-looking best answers; long text in the stress state.
    get(/^\/ustaad\/members\/[^/]+\/best-answers$/, BestAnswersPageDto, (c) => ({
      body: {
        items: [
          {
            answerId: '019a0000-0000-7000-8000-0000000000b1',
            questionCode: 'UQ-RPR-2026-BEST01',
            // The Hindi page gets a Hindi title and a Hindi long tail (an English tail failed the Hindi gate, audit 2026-12-01).
            questionTitle:
              c.locale === 'hi' ? nameHi(c, 'एक्टिवा 6G पिकअप कम है') : name(c, 'Activa 6G pickup is low'),
            segmentCode: 'two_wheeler',
            workCode: 'engine',
            excerpt:
              c.locale === 'hi'
                ? 'रोलर वेट बदलो, बेल्ट भी देखो।'
                : 'Change the roller weights and check the belt.',
            hasVoice: false,
            helpful: 12,
            answeredAt: '2026-11-28T10:00:00.000Z',
          },
          {
            answerId: '019a0000-0000-7000-8000-0000000000b2',
            questionCode: 'UQ-RPR-2026-BEST02',
            questionTitle: null,
            segmentCode: null,
            workCode: 'battery',
            excerpt: null,
            hasVoice: true,
            helpful: 3,
            answeredAt: '2026-11-26T10:00:00.000Z',
          },
        ],
        nextCursor: null,
      } satisfies Out<typeof BestAnswersPageDto>,
    })),
  ];
}

// ── My card ───────────────────────────────────────────────────────────────────────────────────────────────────

const LEVELS = {
  chhotu: { current: 'apprentice', level: 'apprentice', state: 'unverified', track: 'apprentice' },
  pending: {
    current: 'ustaad_pending',
    level: 'ustaad_pending',
    state: 'pending_verification',
    track: 'ustaad',
  },
  pakka: { current: 'pakka', level: 'pakka', state: 'verified', track: 'ustaad' },
  master: { current: 'master', level: 'master', state: 'verified', track: 'ustaad' },
  'no-badges': { current: 'naya', level: 'naya', state: 'verified', track: 'ustaad' },
  // A level up yesterday and a medal earned today: the full-screen moment opens over Me (redesign 2026-11-30).
  moment: { current: 'pakka', level: 'pakka', state: 'verified', track: 'ustaad' },
} as const;

const levelOf = (c: AuditCase) => {
  const k = String(c.state.card);
  return k in LEVELS ? LEVELS[k as keyof typeof LEVELS] : LEVELS.chhotu;
};

function card(c: AuditCase): Out<typeof MyCardDto> {
  const l = levelOf(c);
  const top = l.current === 'master';
  const need = (n: number) => ({ ...group, minFollowers: n * 10, minBestAnswers: n, minVideos: n });
  // The API answers badges in the member's language (`?lang=`): the Hindi case gets Hindi (Hindi gate, audit
  // 2026-11-29 flagged "Helper", "Storyteller", "Guru" and the English rule on /hi).
  const hi = c.locale === 'hi';
  const moment = c.state.card === 'moment';
  // Held medals carry an old award date so no celebration moment covers the audited page; kinds cover all 3 metals.
  const badge = (code: string, en: string, hiName: string, held: boolean, kind = 'fun') => ({
    code,
    name: hi ? nameHi(c, hiName) : name(c, en),
    rule: hi
      ? 'पाँच ऐसे सवालों के जवाब दें जिन्हें दूसरे मैकेनिक काम का बताएँ'
      : 'Answer five questions that other mechanics mark helpful',
    icon: 'star',
    held,
    kind,
    progress: held ? null : { have: 3, need: 5 },
    awardedAt: held
      ? moment
        ? new Date(Date.now() - 3_600_000).toISOString()
        : '2026-10-01T10:00:00.000Z'
      : null,
  });
  const none = c.state.card === 'no-badges';
  return {
    member: {
      ...MEMBER,
      displayName: name(c, MEMBER.displayName),
      displayNameHi: nameHi(c, MEMBER.displayNameHi),
      photoMediaId: c.state.photo === 'set' ? uuid(949) : null,
      level: l.level,
      track: l.track,
      verificationState: l.state,
      specialities: ['two_wheeler', 'battery', 'electrical'],
    },
    followers: top ? '1.2k' : '38',
    qualifiedFollowers: top ? 300 : 17,
    izzat: top ? 940 : 120,
    answers: top ? 210 : 24,
    bestAnswers: top ? 80 : 6,
    videos: top ? 40 : 3,
    recommendations: top ? 12 : 1,
    helpedThisWeek: c.state.card === 'master' || c.state.card === 'pakka' ? 7 : 0,
    // Optional profile photo (2026-12-01): none (initials + Add a photo), set (photo + Change / Remove), off (admin switch).
    photosEnabled: c.state.photo !== 'off',
    badges: [
      badge('helper', 'Helper', 'मददगार', !none),
      badge('storyteller', 'Storyteller', 'किस्सागो', !none && top, 'speciality'),
      badge('guru', 'Guru', 'गुरु', false, 'level'),
    ],
    // Speciality steps (spec 23 § 9.3): one per metal, with real-looking progress; none in the empty state.
    specialities: none
      ? []
      : [
          {
            code: 'battery',
            step: 'pakka',
            best: 23,
            askers: 14,
            next: { step: 'mahir', best: 40, askers: 20 },
          },
          {
            code: 'two_wheeler',
            step: 'shuru',
            best: 6,
            askers: 5,
            next: { step: 'pakka', best: 10, askers: 0 },
          },
          ...(top ? [{ code: 'electrical', step: 'mahir' as const, best: 44, askers: 26, next: null }] : []),
        ],
    levelSince: moment ? new Date(Date.now() - 86_400_000).toISOString() : '2026-10-01T10:00:00.000Z',
    ladder: [
      { level: 'naya', name: 'Naya Ustaad', perk: 'Verified tick', groups: [need(1)], staffReview: false },
      {
        level: 'pakka',
        name: 'Pakka Ustaad',
        perk: 'Higher in search',
        groups: [need(2)],
        staffReview: false,
      },
      { level: 'bada', name: 'Bada Ustaad', perk: 'Answer badge', groups: [need(5)], staffReview: true },
      { level: 'master', name: 'Master Ustaad', perk: 'Mentor mark', groups: [need(10)], staffReview: true },
    ],
    current: l.current,
  };
}

export function ustaadMeMocks(): Mock[] {
  return [
    ...mediaMocks(),
    get(/^\/ustaad\/me$/, MeResponseDto, (c) => {
      const l = levelOf(c);
      return {
        body: {
          member: {
            ...MEMBER,
            level: l.level,
            track: l.track,
            verificationState: l.state,
          },
          staffPreview: false,
        } satisfies Out<typeof MeResponseDto>,
      };
    }),
    get(/^\/ustaad\/me\/card$/, MyCardDto, (c) => (c.state.card === 'error' ? failed() : { body: card(c) })),
  ];
}
