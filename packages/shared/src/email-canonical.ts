/**
 * One key per mailbox, for rate limits on typed addresses (review 2026-11-29): lowercase, trimmed, the `+tag` removed,
 * and for Gmail also the dots removed and `googlemail.com` folded into `gmail.com` (those all reach one inbox).
 * Never used to deliver mail: messages go to the address as typed (or the account's verified one).
 */
export function canonicalEmail(email: string): string {
  const value = email.trim().toLowerCase();
  const at = value.lastIndexOf('@');
  if (at < 1) return value;
  let local = value.slice(0, at);
  let domain = value.slice(at + 1);
  const plus = local.indexOf('+');
  if (plus > 0) local = local.slice(0, plus);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replaceAll('.', '');
  return `${local}@${domain}`;
}
