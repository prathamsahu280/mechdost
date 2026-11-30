import {
  MechanicApplicationReceivedSchema,
  MyMechanicApplicationSchema,
  type MechanicApplication,
  type MechanicApplicationReceived,
  type MyMechanicApplication,
} from '@mechdost/shared/partners';
import { authed, type ApiResult } from './orders-api';

/**
 * "Apply as a mechanic", signed in (founder 2026-11-30: the Mechanic Network is for workshops and approved mechanics).
 * `GET/POST /v1/me/mechanic-application`; answers validated with the shared schemas (hard rule 4).
 */
export function myMechanicApplication(locale: string): Promise<ApiResult<MyMechanicApplication>> {
  return authed(locale, '/me/mechanic-application', MyMechanicApplicationSchema);
}

export function submitMechanicApplication(
  locale: string,
  body: MechanicApplication,
): Promise<ApiResult<MechanicApplicationReceived>> {
  return authed(locale, '/me/mechanic-application', MechanicApplicationReceivedSchema, {
    method: 'POST',
    body,
  });
}
