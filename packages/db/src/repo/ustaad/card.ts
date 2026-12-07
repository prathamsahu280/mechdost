/**
 * My card and level ladder (spec 23 § 5 `/ustaad/me`, § 9; plan task B3/B5): the member's own card facts, counters,
 * badges held and the ladder with "You are here" and the qualified-follower count next to the rule. Phone never part
 * of it (SR-34). Text comes in the member's language (`*_hi` columns, hard rule 10).
 */
import { and, asc, eq, gte, isNull, ne, sql } from 'drizzle-orm';
import type { UstaadMemberStatus } from '@mechdost/shared/ustaad/codes';
import type { MyCard } from '@mechdost/shared/ustaad/dto/verification';
import { shownIzzat } from '@mechdost/shared/ustaad/izzat';
import { DEFAULT_LEVEL_RULES, qualifiedFollowers } from '@mechdost/shared/ustaad/levels';
import { ladderUnlocks } from '@mechdost/shared/ustaad/ladder';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import { badgeProgress } from '@mechdost/shared/ustaad/medals';
import {
  users,
  ustaadBadgeAwards,
  ustaadBadges,
  ustaadFollows,
  ustaadLevelRules,
  ustaadMemberCounters,
  ustaadMembers,
  ustaadAnswers,
  ustaadQuestions,
} from '../../schema';

const HELPED_WINDOW_MS = 7 * 86_400_000;
import { NotFoundError } from '../errors';
import type { Tx } from '../orders';
import { badgeFacts, ustaadSpecialitySteps } from './maintenance';
import { ustaadMemberOfUser } from './members';
import { readUstaadSettingValues } from './settings';
import { citySettingValues } from '../mechanic-price';

/** Counts above 1,000 are rounded on cards ("1.2k", spec 23 § 9.2); the exact number below. */
export function roundedCount(n: number): string {
  if (n < 1000) return String(n);
  const k = Math.floor(n / 100) / 10;
  return `${String(k)}k`;
}

/** The ladder sheet's unlock rows for this member's city (founder 2026-12-08): network settings + city checkout rules. */
async function ladderUnlocksFor(
  tx: Tx,
  memberId: string,
): Promise<{ unlocks: MyCard['unlocks']; mechanicDiscountBp: number | null }> {
  const [m] = await tx
    .select({ cityId: ustaadMembers.cityId })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.id, memberId))
    .limit(1);
  const u = await readUstaadSettingValues(tx, [
    'ustaad.perks.answer_min_level',
    'ustaad.perks.apply_jobs_min_level',
    'ustaad.verify.vouch_min_level',
    'ustaad.perks.mechanic_price_min_level',
    'ustaad.perks.credit_min_level',
    'ustaad.perks.workshop_min_level',
    'ustaad.perks.post_jobs_min_level',
    'ustaad.perks.member_jobs_enabled',
  ]);
  const c = m
    ? await citySettingValues(tx, m.cityId, [
        'checkout.cod_ustaad_verified',
        'checkout.cod_ustaad_min_level',
        'checkout.mechanic_price_enabled',
        'checkout.mechanic_price_discount_bp',
      ])
    : new Map<string, unknown>();
  const S = OPERATIONAL_SETTINGS;
  const flag = (k: 'checkout.cod_ustaad_verified' | 'checkout.mechanic_price_enabled') => {
    const v = c.get(k);
    return typeof v === 'boolean' ? v : S[k].default;
  };
  const codMin = c.get('checkout.cod_ustaad_min_level');
  const bp = c.get('checkout.mechanic_price_discount_bp');
  const discountBp = typeof bp === 'number' ? bp : S['checkout.mechanic_price_discount_bp'].default;
  const mechanicOn = flag('checkout.mechanic_price_enabled') && discountBp > 0;
  return {
    unlocks: ladderUnlocks({
      answer: u['ustaad.perks.answer_min_level'],
      applyJobs: u['ustaad.perks.apply_jobs_min_level'],
      teach: u['ustaad.verify.vouch_min_level'],
      codMinIndex: typeof codMin === 'number' ? codMin : S['checkout.cod_ustaad_min_level'].default,
      codOn: flag('checkout.cod_ustaad_verified'),
      mechanicPrice: u['ustaad.perks.mechanic_price_min_level'],
      mechanicPriceOn: mechanicOn,
      credit: u['ustaad.perks.credit_min_level'],
      // 7-day credit ships switched off with a ₹0 limit (decision 2026-12-08); the credit build turns this on from
      // its own switch.
      creditOn: false,
      openWorkshop: u['ustaad.perks.workshop_min_level'],
      postJobs: u['ustaad.perks.post_jobs_min_level'],
      memberJobsOn: u['ustaad.perks.member_jobs_enabled'] === true,
    }),
    mechanicDiscountBp: mechanicOn ? discountBp : null,
  };
}

export async function ustaadMyCard(tx: Tx, userId: string, lang: 'hi' | 'en'): Promise<MyCard> {
  const member = await ustaadMemberOfUser(tx, userId);
  if (!member || member.status === 'left') throw new NotFoundError('Not a member');
  const hi = lang === 'hi';
  const [c] = await tx
    .select()
    .from(ustaadMemberCounters)
    .where(eq(ustaadMemberCounters.memberId, member.id))
    .limit(1);
  const [row] = await tx
    .select({
      workshopId: ustaadMembers.workshopId,
      levelSince: ustaadMembers.levelSince,
      founding: ustaadMembers.founding,
    })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.id, member.id))
    .limit(1);
  const s = await readUstaadSettingValues(tx, [
    'ustaad.levels.follower_min_age_days',
    'ustaad.levels.follower_exclude_same_garage',
  ]);
  const followers = await tx
    .select({
      followerId: ustaadFollows.followerId,
      counted: ustaadFollows.counted,
      verificationState: ustaadMembers.verificationState,
      status: ustaadMembers.status,
      workshopId: ustaadMembers.workshopId,
      accountCreatedAt: users.createdAt,
    })
    .from(ustaadFollows)
    .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadFollows.followerId))
    .innerJoin(users, eq(users.id, ustaadMembers.userId))
    .where(eq(ustaadFollows.followeeId, member.id));
  const qualified = qualifiedFollowers(
    followers.map((f) => ({
      followerId: f.followerId,
      counted: f.counted,
      verified: f.verificationState === 'verified',
      status: f.status as UstaadMemberStatus,
      workshopId: f.workshopId,
      accountCreatedAt: f.accountCreatedAt,
    })),
    new Date(),
    {
      minAgeDays: Number(s['ustaad.levels.follower_min_age_days']),
      excludeSameGarage: s['ustaad.levels.follower_exclude_same_garage'] === true,
      followeeWorkshopId: row?.workshopId ?? null,
    },
  );
  const badges = await tx
    .select({
      code: ustaadBadges.code,
      nameEn: ustaadBadges.nameEn,
      nameHi: ustaadBadges.nameHi,
      ruleEn: ustaadBadges.ruleEn,
      ruleHi: ustaadBadges.ruleHi,
      icon: ustaadBadges.icon,
      kind: ustaadBadges.kind,
      rule: ustaadBadges.rule,
      held: ustaadBadgeAwards.id,
      awardedAt: ustaadBadgeAwards.awardedAt,
    })
    .from(ustaadBadges)
    .leftJoin(
      ustaadBadgeAwards,
      and(
        eq(ustaadBadgeAwards.badgeCode, ustaadBadges.code),
        eq(ustaadBadgeAwards.memberId, member.id),
        isNull(ustaadBadgeAwards.revokedAt),
      ),
    )
    .where(eq(ustaadBadges.active, true))
    .orderBy(asc(ustaadBadges.code));
  // The counts behind "6 / 10" on a not-yet medal; skipped when every active badge is already held.
  const facts = badges.some((b) => b.held === null)
    ? await badgeFacts(tx, member.id, row?.founding ?? false, new Date())
    : null;
  const rules = await tx
    .select()
    .from(ustaadLevelRules)
    .orderBy(asc(ustaadLevelRules.position), asc(ustaadLevelRules.ruleGroup));
  const byLevel = new Map<string, typeof rules>();
  for (const r of rules) byLevel.set(r.level, [...(byLevel.get(r.level) ?? []), r]);
  const ladder = (['naya', 'pakka', 'bada', 'master'] as const).map((level) => {
    // Empty admin table → the engine's founder rules (the same fallback as `recomputeUstaadLevel`); the page then
    // uses its own locale names for the level.
    const groups = byLevel.get(level) ?? DEFAULT_LEVEL_RULES.filter((r) => r.level === level);
    const first = byLevel.get(level)?.[0];
    return {
      level,
      name: first ? (hi ? first.nameHi : first.nameEn) : '',
      perk: first ? (hi ? first.perkHi : first.perkEn) : '',
      groups: groups.map((g) => ({
        minFollowers: g.minFollowers,
        minBestAnswers: g.minBestAnswers,
        minHelpfulPct: g.minHelpfulPct,
        minVerifiedYears: g.minVerifiedYears,
        minVideos: g.minVideos,
        minRecommendations: g.minRecommendations,
      })),
      staffReview: groups.some((g) => g.needsStaffReview) || level === 'bada' || level === 'master',
    };
  });
  // Rolling 7 days (never resets to zero on a Monday); served by ustaad_answers (author_id, created_at).
  const [helped] = await tx
    .select({ n: sql<number>`count(distinct ${ustaadQuestions.askerId})::int` })
    .from(ustaadAnswers)
    .innerJoin(ustaadQuestions, eq(ustaadQuestions.id, ustaadAnswers.questionId))
    .where(
      and(
        eq(ustaadAnswers.authorId, member.id),
        eq(ustaadAnswers.status, 'visible'),
        gte(ustaadAnswers.createdAt, new Date(Date.now() - HELPED_WINDOW_MS)),
        ne(ustaadQuestions.askerId, member.id),
      ),
    );
  const specialities = (await ustaadSpecialitySteps(tx, member.id)).map((sp) => ({
    code: sp.code,
    // The nightly job moves the stored step up; show what is already earned so the case never lags a night behind.
    step: sp.earned,
    best: sp.best,
    askers: sp.askers,
    next:
      sp.next && sp.next.step !== 'shuru'
        ? { step: sp.next.step, best: sp.next.best, askers: sp.next.askers }
        : null,
  }));
  const { unlocks, mechanicDiscountBp } = await ladderUnlocksFor(tx, member.id);
  return {
    member,
    unlocks,
    mechanicDiscountBp,
    specialities,
    helpedThisWeek: helped?.n ?? 0,
    photosEnabled:
      (await readUstaadSettingValues(tx, ['ustaad.profile.photos_enabled']))[
        'ustaad.profile.photos_enabled'
      ] !== false,
    followers: roundedCount(c?.followers ?? 0),
    qualifiedFollowers: qualified,
    izzat: shownIzzat(c?.izzat ?? 0),
    answers: c?.answers ?? 0,
    bestAnswers: c?.bestAnswers ?? 0,
    videos: c?.videosWatched ?? 0,
    recommendations: c?.recommendations ?? 0,
    badges: badges.map((b) => ({
      code: b.code,
      name: hi ? b.nameHi : b.nameEn,
      rule: hi ? b.ruleHi : b.ruleEn,
      icon: b.icon,
      held: b.held !== null,
      kind: b.kind,
      // Progress only for a badge not held yet, from the award job's own counts (never an invented number).
      progress: b.held === null && facts ? badgeProgress(b.rule, facts) : null,
      awardedAt: b.held !== null && b.awardedAt ? b.awardedAt.toISOString() : null,
    })),
    levelSince: row?.levelSince ? row.levelSince.toISOString() : null,
    ladder,
    current: member.level,
  };
}
