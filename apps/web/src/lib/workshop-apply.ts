import type { WorkshopApplicantRole, WorkshopApplicationVehicle } from '@mechdost/shared/partner-codes';
import type { WorkshopApplication } from '@mechdost/shared/partners';
import { mechanicSubmitError, type MechanicSubmitError } from './mechanic-apply';

/**
 * The real workshop application (founder 2026-12-17, Q111: the form is on the page, not a WhatsApp hand-off). Pure
 * helpers so the request body and the error mapping are unit-tested without rendering the form.
 */
export interface WorkshopFormValues {
  name: string;
  business: string;
  pincode: string;
  /** The "areas you serve" PINs besides the base PIN (founder 2026-12-21). */
  servicePincodes?: readonly string[];
  applicantRole: WorkshopApplicantRole;
  vehicles: readonly WorkshopApplicationVehicle[];
  details: string;
  /** Ticked the labour promise (only asked while the admin has the promise on). */
  labourPromise: boolean;
}

/** `POST /v1/me/workshop-application`: the account's phone is used, so none is sent. Call after the form validated. */
export function workshopApplicationBody(v: WorkshopFormValues): WorkshopApplication {
  return {
    name: v.name.trim(),
    business: v.business.trim(),
    pincode: v.pincode,
    ...(v.servicePincodes && v.servicePincodes.length > 0
      ? { servicePincodes: [...new Set(v.servicePincodes)] }
      : {}),
    applicantRole: v.applicantRole,
    vehicles: [...new Set(v.vehicles)],
    details: v.details.trim(),
    ...(v.labourPromise ? { labourPromise: true } : {}),
    consent: true,
  };
}

export type WorkshopSubmitError = MechanicSubmitError | { key: 'labourPromiseRequired'; values?: undefined };

/** The message for a failed submit: a locale key plus its values (codes come from the API, never its text). */
export function workshopSubmitError(failure: {
  status: number;
  code: string;
  retryAfterSeconds?: number;
}): WorkshopSubmitError {
  if (failure.code === 'LABOUR_PROMISE_REQUIRED') return { key: 'labourPromiseRequired' };
  if (failure.code === 'APPLICATION_INVALID') return { key: 'mechErrInvalid' };
  return mechanicSubmitError(failure);
}
