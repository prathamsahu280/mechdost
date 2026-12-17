import {
  MyWorkshopApplicationSchema,
  WorkshopApplicationReceivedSchema,
  type MyWorkshopApplication,
  type WorkshopApplication,
  type WorkshopApplicationReceived,
} from '@mechdost/shared/partners';
import { authed, type ApiResult } from './orders-api';

/**
 * "Apply as a workshop", signed in (founder 2026-12-17, Q111). `GET/POST /v1/me/workshop-application`; answers
 * validated with the shared schemas (hard rule 4).
 */
export function myWorkshopApplication(locale: string): Promise<ApiResult<MyWorkshopApplication>> {
  return authed(locale, '/me/workshop-application', MyWorkshopApplicationSchema);
}

export function submitWorkshopApplication(
  locale: string,
  body: WorkshopApplication,
): Promise<ApiResult<WorkshopApplicationReceived>> {
  return authed(locale, '/me/workshop-application', WorkshopApplicationReceivedSchema, {
    method: 'POST',
    body,
  });
}
