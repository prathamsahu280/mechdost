import { POLICY_KEYS, type PolicyDoc, type PolicyIcon, type PolicyKey } from '@mechdost/shared/policy';

/**
 * Small helpers for policy pages and the policy editor preview (design 2026-11-15 item 5). Pure: no React, no fetch.
 */

/** "15 November 2026" / "15 नवंबर 2026" from a `YYYY-MM-DD` date (UTC, so the day never shifts with the time zone). */
export function policyDateLabel(isoDate: string, locale: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

/** Ustaad Network Community Rules sections (spec 23 § 13, task F3), shared by the page and the editor. */
export const COMMUNITY_RULES_SECTIONS = [
  { key: 'who', icon: 'wrench' },
  { key: 'respect', icon: 'handshake' },
  { key: 'safety', icon: 'alert' },
  { key: 'privacy', icon: 'eyeOff' },
  { key: 'illegal', icon: 'ban' },
  { key: 'children', icon: 'child' },
  { key: 'honest', icon: 'check' },
  { key: 'jobs', icon: 'briefcase' },
  { key: 'report', icon: 'flag' },
  { key: 'enforcement', icon: 'shield' },
  { key: 'appeal', icon: 'mail' },
] as const;

/** Public path of each policy page (the page shows the published text, else its built-in text). */
export const POLICY_PATH: Record<PolicyKey, string> = {
  'policy.privacy': '/policies/privacy',
  'policy.returns': '/policies/returns',
  'policy.delivery': '/policies/delivery',
  'policy.service': '/policies/service-terms',
  'policy.terms': '/terms',
  'policy.community_rules': '/policies/community-rules',
};

/** The built-in section keys of each policy page, in page order (the `policies.<page>.<key>Title/Body` texts). */
export const POLICY_PAGES: Record<
  PolicyKey,
  { namespace: string; sections: readonly { key: string; icon: PolicyIcon }[] }
> = {
  'policy.privacy': {
    namespace: 'policies.privacy',
    sections: [
      { key: 'who', icon: 'building' },
      { key: 'collect', icon: 'folder' },
      { key: 'purpose', icon: 'target' },
      { key: 'share', icon: 'handshake' },
      { key: 'analytics', icon: 'chart' },
      { key: 'assistant', icon: 'bot' },
      { key: 'errors', icon: 'wrench' },
      { key: 'safe', icon: 'lock' },
      { key: 'rights', icon: 'hand' },
      // Ustaad Network (spec 23 § 13, 2026-11-26): mechanics only.
      { key: 'ustaad', icon: 'wrench' },
      { key: 'ustaadAudience', icon: 'users' },
      { key: 'ustaadLocation', icon: 'pin' },
      { key: 'ustaadCorrection', icon: 'pen' },
      { key: 'ustaadModeration', icon: 'shield' },
      { key: 'ustaadRetention', icon: 'calendar' },
      { key: 'ustaadConsents', icon: 'check' },
      { key: 'ustaadGrievance', icon: 'mail' },
    ],
  },
  'policy.delivery': {
    namespace: 'policies.delivery',
    sections: [
      { key: 'pin', icon: 'pin' },
      { key: 'prices', icon: 'receipt' },
      { key: 'confirm', icon: 'store' },
      { key: 'code', icon: 'key' },
      { key: 'pay', icon: 'cash' },
      { key: 'cancel', icon: 'hand' },
    ],
  },
  'policy.returns': {
    namespace: 'policies.returns',
    sections: [
      { key: 'noReturns', icon: 'ban' },
      { key: 'faulty', icon: 'wrench' },
      { key: 'unfulfilled', icon: 'repeat' },
      { key: 'refunds', icon: 'card' },
      { key: 'coins', icon: 'coins' },
    ],
  },
  'policy.terms': {
    namespace: 'policies.terms',
    sections: [
      { key: 'who', icon: 'building' },
      { key: 'account', icon: 'user' },
      { key: 'orders', icon: 'cart' },
      { key: 'payments', icon: 'card' },
      { key: 'returns', icon: 'repeat' },
      { key: 'services', icon: 'wrench' },
      { key: 'coins', icon: 'coins' },
      { key: 'messages', icon: 'message' },
      { key: 'use', icon: 'check' },
      { key: 'partners', icon: 'handshake' },
      { key: 'ustaad', icon: 'toolbox' },
      { key: 'ustaadContent', icon: 'camera' },
      { key: 'ustaadEnforcement', icon: 'shield' },
      { key: 'liability', icon: 'scale' },
      { key: 'privacy', icon: 'lock' },
      { key: 'changes', icon: 'pen' },
      { key: 'contact', icon: 'phone' },
    ],
  },
  'policy.community_rules': {
    namespace: 'policies.communityRules',
    sections: COMMUNITY_RULES_SECTIONS,
  },
  'policy.service': {
    namespace: 'policies.service',
    sections: [
      { key: 'find', icon: 'pin' },
      { key: 'proposal', icon: 'calendar' },
      { key: 'estimate', icon: 'pen' },
      { key: 'cancel', icon: 'hand' },
      { key: 'bill', icon: 'card' },
      { key: 'pickup', icon: 'car' },
    ],
  },
};

/** The claim window the built-in returns text names (`{days}`); the same value the page passes. */
const BUILT_IN_DAYS = '7';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
/**
 * Text of one message. The shipped messages are precompiled at build time (spec 16, incident 2026-11-22): a message
 * with arguments is an array of text and `[name]` nodes, which becomes `{name}` again (`{days}` is filled in). A
 * raw ICU string (tests) is unescaped the same way.
 */
const textOf = (v: unknown): string => {
  if (typeof v === 'string') return v.replaceAll("''", "'").replaceAll('{days}', BUILT_IN_DAYS);
  if (!Array.isArray(v)) return '';
  return v
    .map((node: unknown) => {
      if (typeof node === 'string') return node;
      if (Array.isArray(node) && node.length === 1 && typeof node[0] === 'string') {
        return node[0] === 'days' ? BUILT_IN_DAYS : `{${node[0]}}`;
      }
      return '';
    })
    .join('');
};

/**
 * The built-in text of a policy page as an editable document ("Start from the current text"), read from the locale
 * messages in the language being edited. `{company}`, `{address}` and `{phone}` stay as placeholders. Null when the
 * page has no built-in text in `messages`.
 */
export function builtInPolicy(messages: unknown, key: PolicyKey, today: string): PolicyDoc | null {
  const page = POLICY_PAGES[key];
  let node: unknown = messages;
  for (const part of page.namespace.split('.')) node = isRecord(node) ? node[part] : null;
  if (!isRecord(node)) return null;
  const sections = page.sections.flatMap(({ key: k, icon }) => {
    const heading = textOf(node[`${k}Title`]);
    const body = textOf(node[`${k}Body`]);
    return heading && body ? [{ heading, body, icon }] : [];
  });
  const title = textOf(node.title);
  return title && sections.length > 0 ? { title, lead: textOf(node.lead), updatedOn: today, sections } : null;
}

/** Keys of the editable policies, for the editor's list. */
export const EDITABLE_POLICIES: readonly PolicyKey[] = POLICY_KEYS;

/** A blank document to start from (when the built-in text cannot be copied). */
export const blankPolicy = (today: string): PolicyDoc => ({
  title: '',
  lead: '',
  updatedOn: today,
  sections: [{ heading: '', body: '' }],
});
