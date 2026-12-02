/**
 * Typed fixtures of the Mechanic Network join, first-time guide, garage-owner confirm and partner-status screens
 * (spec 23 § 21i-L, batch I) for the API-mode audit. Every body carries the shared schema the screen parses with, so a
 * fixture that drifts from the API contract fails the case (hard rule 4). Sample names only; no phone numbers.
 *
 * Row states: Join `step=1..5`, `form=clean|errors` (the page set-up in `hooks.ts` fills the earlier steps and presses
 * Next); Welcome `tutorial=first|middle|last|no-recording|error` (the set-up presses Next to the card);
 * Attest `attest=loading|gone|ask|confirm-errors|location-denied|decline|done` (the set-up opens the form, and for
 * `done` answers the security check with a stub); Partner status `verify=none|asked|proof|review|verified|rejected`;
 * `stress=long-text` for long en and hi names. Nothing here keeps state between calls: the answer is built from the
 * case and the request.
 */
import { PublicPincodeList } from '@mechdost/shared/geo-api';
import { MyMechanicApplicationSchema } from '@mechdost/shared/partners';
import { MemberViewDto } from '@mechdost/shared/ustaad/dto/members';
import {
  AttestOutcomeDto,
  AttestPageDto,
  AttestSubmitDto,
  OnboardingViewDto,
  TutorialDto,
  VerificationStatusDto,
} from '@mechdost/shared/ustaad/dto/verification';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';
import { mediaMocks, ustaadFeedMocks } from './ustaad-social-fixtures.ts';
import {
  failed,
  get,
  iso,
  LONG_EN,
  LONG_HI,
  long,
  MEMBER,
  type Out,
  uuid,
} from './ustaad-member-fixtures.ts';

// ── Join ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The join is only sent from step 5 with a real security check, which a shot never gets; the answer is the card.
 * `GET /ustaad/me` is the eligibility probe the form makes first (founder ruling 2026-11-30, workshops and approved
 * mechanics only): `link=eligible` answers 404 USTAAD_NOT_MEMBER (may join: the five steps), `link=not-eligible`
 * answers 403 USTAAD_NOT_ELIGIBLE (the "for mechanics and workshops" card instead of the form).
 */
export const ustaadJoinMocks = (): Mock[] => [
  {
    method: 'GET',
    path: /^\/ustaad\/me$/,
    schema: MemberViewDto,
    reply: ({ c }): Reply =>
      c.state.link === 'not-eligible'
        ? { status: 403, code: 'USTAAD_NOT_ELIGIBLE' }
        : { status: 404, code: 'USTAAD_NOT_MEMBER' },
  },
  {
    // The not-eligible card shows the visitor's own application status; a plain customer has none yet.
    method: 'GET',
    path: /^\/me\/mechanic-application$/,
    schema: MyMechanicApplicationSchema,
    reply: (): Reply => ({
      body: { application: null } satisfies Out<typeof MyMechanicApplicationSchema>,
    }),
  },
  {
    method: 'POST',
    path: /^\/ustaad\/join$/,
    schema: MemberViewDto,
    reply: (): Reply => ({ body: MEMBER satisfies Out<typeof MemberViewDto> }),
  },
];

// ── Signed in, not a member: the placeholder's own card (founder 2026-12-01) ──────────────────────────────────

/**
 * `/ustaad` for a signed-in customer who is not a workshop or approved mechanic: the member probe answers 403
 * USTAAD_NOT_ELIGIBLE, so the Home shows the placeholder with the account's own card. `entry=apply` has no application,
 * `review` is in review, `rejected` was refused, `error` fails the application lookup (the card still offers Apply),
 * `loading` holds the lookup back (the skeleton keeps the card's space). The feed mocks stay behind these because the
 * Home starts drawing before the probe answers (the first matching mock wins).
 */
export const ustaadEntryMocks = (): Mock[] => [
  {
    method: 'GET',
    path: /^\/ustaad\/me$/,
    schema: MemberViewDto,
    // `entry=staff2fa`: staff whose staff session expired (founder 2026-12-02): sign in again, never "apply".
    reply: ({ c }): Reply =>
      c.state.entry === 'staff2fa'
        ? { status: 403, code: 'STAFF_2FA_REQUIRED' }
        : { status: 403, code: 'USTAAD_NOT_ELIGIBLE' },
  },
  {
    method: 'GET',
    path: /^\/me\/mechanic-application$/,
    schema: MyMechanicApplicationSchema,
    reply: ({ c }): Reply => {
      const entry = c.state.entry;
      if (entry === 'error') return { status: 500, code: 'INTERNAL' };
      const status = entry === 'review' ? 'in_review' : entry === 'rejected' ? 'rejected' : null;
      return {
        ...(entry === 'loading' ? { delayMs: 15_000 } : {}),
        body: {
          application: status
            ? {
                code: 'PA-RPR-2026-ABC234',
                status,
                createdAt: iso(4320),
                pincode: '492001',
                specialities: ['two_wheeler', 'engine'],
                yearsClaimed: 6,
                serviceRadiusKm: 5,
              }
            : null,
        } satisfies Out<typeof MyMechanicApplicationSchema>,
      };
    },
  },
  ...ustaadFeedMocks(),
];

// ── Apply as a mechanic, signed in (founder 2026-12-01: skills, experience and area are selected) ──────────────

/**
 * `/partners/apply/mechanic`: no application yet, so the form shows. `pins=list` answers the city's PIN list (the area
 * is a select with area names), `pins=down` fails it (the PIN falls back to a typed field, never a crash).
 */
export const mechanicApplyMocks = (): Mock[] => [
  {
    method: 'GET',
    path: /^\/me\/mechanic-application$/,
    schema: MyMechanicApplicationSchema,
    reply: (): Reply => ({
      body: { application: null } satisfies Out<typeof MyMechanicApplicationSchema>,
    }),
  },
  {
    method: 'GET',
    path: /^\/cities\/RPR\/pincodes$/,
    schema: PublicPincodeList,
    reply: ({ c }): Reply =>
      c.state.pins === 'down'
        ? { status: 500, code: 'INTERNAL' }
        : {
            body: {
              city: 'RPR',
              pincodes: [
                {
                  pincode: '492001',
                  area: c.locale === 'hi' ? 'रायपुर चौक' : 'Raipur Chowk',
                  lat: 21.25,
                  lng: 81.63,
                },
                { pincode: '492004', area: c.locale === 'hi' ? 'पंडरी' : 'Pandri', lat: 21.23, lng: 81.64 },
                { pincode: '492099', area: null, lat: null, lng: null },
              ],
            } satisfies Out<typeof PublicPincodeList>,
          },
  },
];

// ── Welcome (first-time guide) ────────────────────────────────────────────────────────────────────────────────

type Pair = readonly [title: string, body: string];
const CARDS: readonly { code: string; en: Pair; hi: Pair }[] = [
  {
    code: 'ask',
    en: ['Ask by voice', 'Press the mic and say what is wrong. Other mechanics answer.'],
    hi: ['बोलकर पूछें', 'माइक दबाएँ और बताएँ क्या खराबी है। दूसरे मैकेनिक जवाब देंगे।'],
  },
  {
    code: 'show_work',
    en: ['Show your work', 'Post a photo or a short video of a job you finished.'],
    hi: ['अपना काम दिखाएँ', 'किए हुए काम की फोटो या छोटा वीडियो डालें।'],
  },
  {
    code: 'answer',
    en: ['Answer and be known', 'Helpful answers raise your Izzat and your level.'],
    hi: ['जवाब दें, पहचान बनाएँ', 'काम के जवाब से आपकी इज़्ज़त और स्तर बढ़ते हैं।'],
  },
  {
    code: 'levels',
    en: ['Levels and badges', 'Grow from Chhotu to Master Ustaad, one step at a time.'],
    hi: ['स्तर और बैज', 'छोटू से मास्टर उस्ताद तक, एक-एक कदम।'],
  },
  {
    code: 'pin',
    en: ['Put your shop on the map', 'Add your pin so customers nearby can find you.'],
    hi: ['दुकान नक्शे पर डालें', 'अपना पिन लगाएँ ताकि पास के ग्राहक आपको ढूँढ सकें।'],
  },
  {
    code: 'dukaan',
    en: ['Your Dukaan', 'A page for your garage with your best work.'],
    hi: ['आपकी दुकान', 'आपके गैराज का पन्ना, आपके सबसे अच्छे काम के साथ।'],
  },
];

function tutorial(c: AuditCase, lang: string): Out<typeof TutorialDto> {
  const recorded = c.state.tutorial !== 'no-recording';
  return {
    cards: CARDS.map((card, n) => {
      const [title, body] = lang === 'en' ? card.en : card.hi;
      return {
        code: card.code,
        position: n + 1,
        title: long(c) && n === 0 ? `${title}: ${lang === 'en' ? LONG_EN : LONG_HI}` : title,
        body,
        imageMediaId: null,
        audioMediaId: recorded ? uuid(2100 + n) : null,
      };
    }),
    coachmarks: [],
  };
}

export const ustaadWelcomeMocks = (): Mock[] => [
  ...mediaMocks(),
  get(/^\/ustaad\/tutorial$/, TutorialDto, (c, q) =>
    c.state.tutorial === 'error' ? failed() : { body: tutorial(c, q.get('lang') === 'hi' ? 'hi' : 'en') },
  ),
  {
    method: 'PUT',
    path: /^\/ustaad\/onboarding$/,
    schema: OnboardingViewDto,
    reply: (): Reply => ({
      body: {
        lastCard: 1,
        completed: false,
        skipped: false,
        coachmarksSeen: [],
      } satisfies Out<typeof OnboardingViewDto>,
    }),
  },
];

// ── Attest (the garage owner's page) ──────────────────────────────────────────────────────────────────────────

const attestPage = (c: AuditCase): Out<typeof AttestPageDto> => ({
  // The member's name as they typed it; the Hindi case types it in Devanagari (Hindi gate, audit 2026-11-29).
  memberName:
    c.locale === 'hi'
      ? long(c)
        ? `रमेश साहू ${LONG_HI}`
        : 'रमेश साहू'
      : long(c)
        ? `Ramesh Sahu ${LONG_EN}`
        : 'Ramesh Sahu',
  areaLabel: long(c) ? `Telibandha ${LONG_EN}` : 'Telibandha',
  areaLabelHi: long(c) ? `तेलीबांधा ${LONG_HI}` : 'तेलीबांधा',
  sinceYear: 2019,
  expiresAt: iso(-60 * 24 * 5),
});

export const ustaadAttestMocks = (): Mock[] => [
  {
    method: 'GET',
    path: /^\/ustaad-attest\/[^/]+$/,
    schema: AttestPageDto,
    reply: ({ c }): Reply => {
      // One message for an unknown, used or expired link (the API answers all three the same way).
      if (c.state.attest === 'gone') return { status: 404, code: 'NOT_FOUND' };
      const body = attestPage(c);
      return c.state.attest === 'loading' ? { body, delayMs: 15_000 } : { body };
    },
  },
  {
    method: 'POST',
    path: /^\/ustaad-attest\/[^/]+$/,
    schema: AttestOutcomeDto,
    reply: ({ body }): Reply => {
      const sent = AttestSubmitDto.safeParse(body);
      if (!sent.success) return { status: 400, code: 'VALIDATION' };
      return {
        body: {
          outcome: sent.data.decision === 'confirmed' ? 'received' : 'declined',
        } satisfies Out<typeof AttestOutcomeDto>,
      };
    },
  },
];

// ── Partner status (the member's verification progress) ───────────────────────────────────────────────────────

type Verification = NonNullable<Out<typeof VerificationStatusDto>['verification']>;

const VERIFY: Record<string, Partial<Verification>> = {
  asked: { status: 'requested', attestation: 'requested', vouchesGiven: 0 },
  proof: { status: 'requested', attestation: 'confirmed', vouchesGiven: 1 },
  review: { status: 'in_review', attestation: 'confirmed', vouchesGiven: 2 },
  verified: { status: 'approved', grantedLevel: 'naya', attestation: 'confirmed', vouchesGiven: 2 },
  rejected: { status: 'rejected', reasonCode: 'proofs_mismatch', attestation: 'declined', vouchesGiven: 0 },
};

function verification(c: AuditCase): Out<typeof VerificationStatusDto> {
  const over = VERIFY[String(c.state.verify)];
  if (!over) return { verification: null };
  return {
    verification: {
      id: uuid(2200),
      memberId: MEMBER.id,
      requestedLevel: 'naya',
      grantedLevel: null,
      status: 'requested',
      proofKinds: ['owner', 'vouch'],
      reasonCode: null,
      attestation: null,
      vouchesGiven: 0,
      vouchesNeeded: 2,
      createdAt: iso(60 * 24 * 3),
      decidedAt: over.status === 'approved' || over.status === 'rejected' ? iso(60) : null,
      version: 1,
      ...over,
    },
  };
}

export const ustaadPartnersStatusMocks = (): Mock[] => [
  get(/^\/ustaad\/verification-status$/, VerificationStatusDto, (c) => ({ body: verification(c) })),
];
