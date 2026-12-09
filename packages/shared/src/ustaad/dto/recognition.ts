/**
 * Area leaderboard and Ustaad of the Month DTOs (founder 2026-12-08; spec 23 § 9.7, § 9.8). Strict bodies (no mass
 * assignment): the winner, month and city of an award come from the path or the shortlist, never a free field the
 * server trusts without checking. Member rows carry the member card only (no phone, garage or location).
 */
import { VersionInt } from '../../version';
import { z } from 'zod';
import { USTAAD_LEVELS } from '../codes';
import {
  BOARD_PERIODS,
  BOARD_UNLISTED_REASONS,
  MONTH_PUBLIC_CONSENT,
  SHORTLIST_EXCLUSIONS,
} from '../recognition';
import { CursorDto, MemberCardDto } from './social';

const CityCode = z.string().regex(/^[A-Z]{3}$/);
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const CityRefDto = z.object({ code: CityCode, name: z.string(), nameHi: z.string().nullable() });

export const BoardQueryDto = z
  .object({
    period: z.enum(BOARD_PERIODS).default('month'),
    city: CityCode.optional(),
    /** Area = a PIN in the city; omitted = the whole city. `mine` = the viewer's own PIN. */
    pin: z.union([z.literal('mine'), z.string().regex(/^\d{6}$/)]).optional(),
    cursor: CursorDto.optional(),
  })
  .strict();
export type BoardQuery = z.infer<typeof BoardQueryDto>;

export const BoardRowDto = z.object({
  rank: z.number().int().min(1),
  hunar: z.number().int(),
  member: MemberCardDto,
});
export type BoardRow = z.infer<typeof BoardRowDto>;

export const BoardDto = z.object({
  period: z.enum(BOARD_PERIODS),
  /** The IST month of the monthly board, null for all time. */
  month: Month.nullable(),
  city: CityRefDto,
  area: z.object({ pin: z.string(), label: z.string(), labelHi: z.string().nullable() }).nullable(),
  items: z.array(BoardRowDto),
  nextCursor: z.string().nullable(),
  /** The viewer's own place (null for a staff reader). */
  me: z
    .object({
      rank: z.number().int().min(1).nullable(),
      hunar: z.number().int(),
      reason: z.enum(BOARD_UNLISTED_REASONS).nullable(),
    })
    .nullable(),
  minHunar: z.number().int(),
  /** True when the viewer has no PIN and asked for "my area". */
  areaMissing: z.boolean(),
});
export type Board = z.infer<typeof BoardDto>;

export const BoardCitiesDto = z.object({ items: z.array(CityRefDto), mine: CityCode.nullable() });

// ── Ustaad of the Month (members) ────────────────────────────────────────────────────────────────────────────

export const MonthWinnerDto = z.object({
  awardId: z.uuid(),
  month: Month,
  city: CityRefDto,
  /** The name the public may see: the full name with consent, initials otherwise. */
  shownName: z.string(),
  shownNameHi: z.string().nullable(),
  initialsOnly: z.boolean(),
  /** Only with consent; the card opens the profile. */
  memberId: z.uuid().nullable(),
  photoMediaId: z.uuid().nullable(),
  /** Null for an initials-only winner. */
  level: z.enum(USTAAD_LEVELS).nullable(),
});
export type MonthWinner = z.infer<typeof MonthWinnerDto>;

export const MonthHistoryQueryDto = z
  .object({ city: CityCode.optional(), cursor: CursorDto.optional() })
  .strict();
export const MonthHistoryDto = z.object({
  items: z.array(MonthWinnerDto),
  nextCursor: z.string().nullable(),
});

export const MyMonthAwardDto = z.object({
  award: z
    .object({
      id: z.uuid(),
      month: Month,
      city: CityRefDto,
      coins: z.number().int().min(0),
      consent: z.enum(MONTH_PUBLIC_CONSENT),
      version: z.number().int(),
    })
    .nullable(),
});
export type MyMonthAward = z.infer<typeof MyMonthAwardDto>;

export const MonthConsentBodyDto = z.object({ granted: z.boolean(), expectedVersion: VersionInt }).strict();
export type MonthConsentBody = z.infer<typeof MonthConsentBodyDto>;

/** The months a member won, for the badge on their card ("Ustaad of the Month · Nov 2026"). */
export const MemberMonthBadgesDto = z.object({
  items: z.array(z.object({ month: Month, city: CityRefDto })),
});

// ── Admin ────────────────────────────────────────────────────────────────────────────────────────────────────

export const ShortlistQueryDto = z.object({ city: CityCode, month: Month }).strict();

export const ShortlistRowDto = z.object({
  rank: z.number().int().min(1),
  memberId: z.uuid(),
  handle: z.string(),
  displayName: z.string(),
  displayNameHi: z.string().nullable(),
  level: z.enum(USTAAD_LEVELS),
  hunar: z.number().int(),
  bestAnswers: z.number().int().min(0),
  /** Helpful votes ÷ answers in the month, 0–100; null without answers. */
  helpfulPct: z.number().int().min(0).max(100).nullable(),
  activeDays: z.number().int().min(0),
  strikes: z.number().int().min(0),
  excluded: z.enum(SHORTLIST_EXCLUSIONS).nullable(),
});
export type ShortlistRow = z.infer<typeof ShortlistRowDto>;

export const AdminMonthAwardDto = z.object({
  id: z.uuid(),
  month: Month,
  city: CityRefDto,
  memberId: z.uuid(),
  handle: z.string(),
  displayName: z.string(),
  coins: z.number().int().min(0),
  consent: z.enum(MONTH_PUBLIC_CONSENT),
  postId: z.uuid().nullable(),
  pickedAt: z.string(),
  version: z.number().int(),
});
export type AdminMonthAward = z.infer<typeof AdminMonthAwardDto>;

export const ShortlistDto = z.object({
  city: CityRefDto,
  month: Month,
  closed: z.boolean(),
  enabled: z.boolean(),
  coins: z.number().int().min(0),
  canPick: z.boolean(),
  noRepeatMonths: z.number().int(),
  minActiveDays: z.number().int(),
  award: AdminMonthAwardDto.nullable(),
  items: z.array(ShortlistRowDto),
});
export type Shortlist = z.infer<typeof ShortlistDto>;

export const PickBodyDto = z
  .object({
    city: CityCode,
    month: Month,
    memberId: z.uuid(),
    note: z.string().trim().max(200).optional(),
  })
  .strict();
export type PickBody = z.infer<typeof PickBodyDto>;

export const PickResultDto = z.object({
  award: AdminMonthAwardDto,
  /** False when there was no official MechDost account to post from (`POST …/post` retries). */
  posted: z.boolean(),
});

export const AdminAwardsDto = z.object({ items: z.array(AdminMonthAwardDto) });
export const AdminAwardsQueryDto = z.object({ city: CityCode.optional() }).strict();

/** What the Instagram image route and the caption box need (names per consent; photo URL signed, short-lived). */
export const MonthShareDto = z.object({
  awardId: z.uuid(),
  month: Month,
  monthNameEn: z.string(),
  monthNameHi: z.string(),
  city: CityRefDto,
  shownName: z.string(),
  shownNameHi: z.string().nullable(),
  initialsOnly: z.boolean(),
  photoUrl: z.string().nullable(),
  captionEn: z.string(),
  captionHi: z.string(),
});
export type MonthShare = z.infer<typeof MonthShareDto>;
