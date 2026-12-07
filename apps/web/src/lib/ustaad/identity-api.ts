import {
  MyCardDto,
  OnboardingViewDto,
  SignedMediaUrlDto,
  TutorialDto,
  VerificationStatusDto,
  type MyCard,
  type OnboardingEvent,
  type OnboardingView,
  type Tutorial,
  type VerificationView,
  type WorkshopApplyBody,
  type WorkshopPath,
  WorkshopPathDto,
  WorkshopSentDto,
} from '@mechdost/shared/ustaad/dto/verification';
import { MemberViewDto, type MemberView } from '@mechdost/shared/ustaad/dto/members';
import type { ApiResult } from '../orders-api';
import { authed } from './staff-reader';

/** The optional profile photo (spec 23 § 5): use one of my own cleared uploads, or go back to the initials. */
export const setMyPhoto = (locale: string, mediaId: string): Promise<ApiResult<MemberView>> =>
  authed(locale, '/ustaad/me/photo', MemberViewDto, { method: 'PUT', body: { mediaId } });

export const clearMyPhoto = (locale: string): Promise<ApiResult<MemberView>> =>
  authed(locale, '/ustaad/me/photo', MemberViewDto, { method: 'DELETE' });

/**
 * Ustaad identity calls from the browser (spec 23 § 8): my card, the tutorial and its progress, verification status.
 * Answers are checked with the shared schemas (hard rule 4). Loaded with `import()` from the client islands.
 */
export const fetchMyCard = (locale: string): Promise<ApiResult<MyCard>> =>
  authed(locale, `/ustaad/me/card?lang=${locale === 'en' ? 'en' : 'hi'}`, MyCardDto);

export const fetchTutorial = (locale: string): Promise<ApiResult<Tutorial>> =>
  authed(locale, `/ustaad/tutorial?lang=${locale === 'en' ? 'en' : 'hi'}`, TutorialDto);

export const fetchOnboarding = (locale: string): Promise<ApiResult<OnboardingView>> =>
  authed(locale, '/ustaad/onboarding', OnboardingViewDto);

export const saveOnboarding = (locale: string, event: OnboardingEvent): Promise<ApiResult<OnboardingView>> =>
  authed(locale, '/ustaad/onboarding', OnboardingViewDto, { method: 'PUT', body: event });

export const resetOnboarding = (locale: string): Promise<ApiResult<OnboardingView>> =>
  authed(locale, '/ustaad/onboarding/reset', OnboardingViewDto, { method: 'POST' });

export const fetchVerificationStatus = (
  locale: string,
): Promise<ApiResult<{ verification: VerificationView | null }>> =>
  authed(locale, '/ustaad/verification-status', VerificationStatusDto);

/** A short-lived signed URL for a narration recording (≤ 10 min). */
export const fetchMediaUrl = (locale: string, mediaId: string): Promise<ApiResult<{ url: string }>> =>
  authed(locale, `/ustaad/media/${encodeURIComponent(mediaId)}/url`, SignedMediaUrlDto);

/** Garage Malik unlock (founder 2026-12-08): the gate, the pre-filled fields and any workshop application already sent. */
export const fetchWorkshopPath = (locale: string): Promise<ApiResult<WorkshopPath>> =>
  authed(locale, '/ustaad/me/workshop-path', WorkshopPathDto);

/** Send the pre-filled workshop partner application (staff still approve it, spec 07). */
export const sendWorkshopApplication = (
  locale: string,
  body: WorkshopApplyBody,
): Promise<ApiResult<{ code: string; status: string }>> =>
  authed(locale, '/ustaad/me/workshop-application', WorkshopSentDto, { method: 'POST', body });
