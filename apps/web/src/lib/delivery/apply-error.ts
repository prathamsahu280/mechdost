/**
 * Which message the delivery agent application shows for an API refusal (audit 2026-12-09, M5): a missing verified
 * number, an existing agent account and a bad field each say what to do. Keys are in the `deliveryApply` namespace.
 */
export function agentApplyErrorKey(
  status: number,
  code: string,
): 'errLimit' | 'errPhoneNotVerified' | 'errAlreadyAgent' | 'errCheckFields' | 'errSend' {
  if (status === 429 || code === 'RATE_LIMITED') return 'errLimit';
  if (code === 'PHONE_NOT_VERIFIED') return 'errPhoneNotVerified';
  if (code === 'ALREADY_AGENT') return 'errAlreadyAgent';
  if (code === 'VALIDATION' || code === 'INVALID_INPUT') return 'errCheckFields';
  return 'errSend';
}

/** Cities where MechDost takes delivery-agent applications (spec 15: city-scoped; Raipur first). */
export const AGENT_CITIES = ['RPR'] as const;
export type AgentCity = (typeof AGENT_CITIES)[number];

/** The chosen city, or null when none was chosen: the form asks instead of silently assuming Raipur. */
export function agentCityFrom(value: string): AgentCity | null {
  return AGENT_CITIES.find((c) => c === value) ?? null;
}
