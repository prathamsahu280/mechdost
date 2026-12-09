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
