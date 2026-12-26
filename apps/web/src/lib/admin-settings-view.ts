import {
  needsCoinGuard,
  OPERATIONAL_SETTINGS,
  settingProblem,
  type SettingKey,
  type SettingSpec,
} from '@mechdost/shared/settings';

/**
 * View helpers for Admin → Settings in real sign-in builds (spec 08 "Settings"; Stream D 2026-11-14). The API's
 * registry (`@mechdost/shared/settings`) holds money in paise and durations in minutes or days; the screen shows
 * money in whole rupees and checks every value with the same rules before sending it.
 */
export type SettingUnit =
  | 'rupees'
  | 'minutes'
  | 'hours'
  | 'days'
  | 'units'
  | 'count'
  | 'messages'
  | 'percent'
  | 'tenths'
  | 'kg'
  | 'bp'
  | 'coins'
  | 'requests'
  | 'switch'
  | 'phones'
  | 'pincodes';

/**
 * The unit word after a number box (portal namespace). `count` shows no word: a plain number of jobs, tries or items
 * reads correctly on its own (DC-B2: every count used to say "messages").
 */
export const UNIT_LABEL_KEY = {
  rupees: 'api_set_unit_rupees',
  minutes: 'api_set_unit_minutes',
  hours: 'api_set_unit_hours',
  days: 'api_set_unit_days',
  units: 'api_set_unit_units',
  count: null,
  messages: 'api_set_unit_messages',
  percent: 'api_set_unit_percent',
  tenths: 'api_set_unit_tenths',
  kg: 'api_set_unit_kg',
  requests: 'api_set_unit_requests',
  bp: 'coins_api_unit_bp',
  coins: 'coins_api_unit_coins',
} as const satisfies Record<Exclude<SettingUnit, 'switch' | 'phones' | 'pincodes'>, string | null>;

export function settingUnit(key: SettingKey): SettingUnit {
  const spec: SettingSpec = OPERATIONAL_SETTINGS[key];
  if (spec.kind === 'boolean') return 'switch';
  if (spec.kind === 'phones') return 'phones';
  if (spec.kind === 'pincodes') return 'pincodes';
  if (key.startsWith('api.')) return 'requests';
  if (key.endsWith('_paise')) return 'rupees';
  if (key.endsWith('_minutes') || key.endsWith('_min')) return 'minutes';
  if (key.endsWith('_hours')) return 'hours';
  if (key.endsWith('_days')) return 'days';
  if (key.endsWith('_messages')) return 'messages';
  if (key.endsWith('_pct')) return 'percent';
  if (key.endsWith('_x10')) return 'tenths';
  if (key.endsWith('_kg')) return 'kg';
  if (key.endsWith('_units')) return 'units';
  // Coin rules (spec 20): shares in basis points (100 = 1%), bonuses in coins.
  if (key.endsWith('_bp')) return 'bp';
  if (key.endsWith('_bonus')) return 'coins';
  return 'count';
}

/** Lower and upper bound as the person types them (rupees for money). */
export function settingBounds(key: SettingKey): [number, number] | null {
  const spec: SettingSpec = OPERATIONAL_SETTINGS[key];
  if (spec.kind !== 'int') return null;
  const scale = settingUnit(key) === 'rupees' ? 100 : 1;
  return [Math.ceil(spec.min / scale), Math.floor(spec.max / scale)];
}

export function isNullable(key: SettingKey): boolean {
  const spec: SettingSpec = OPERATIONAL_SETTINGS[key];
  return spec.kind === 'int' && spec.nullable === true;
}

/** A stored setting value: a number, a switch, "no value" or a phone list. */
export type SettingValue = number | boolean | null | readonly string[];

/** A stored value as the input shows it ('' = no value; phone lists as "+91…, +91…"). */
export function toInput(key: SettingKey, value: SettingValue): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value === null) return '';
  if (typeof value !== 'number') return value.join(', ');
  return String(settingUnit(key) === 'rupees' ? value / 100 : value);
}

/** `guard`: an order reward that stays 0 until an anti-abuse guard is chosen (spec 20, COIN_GUARD_REQUIRED). */
export type InputProblem = 'type' | 'range' | 'guard';

export type InputResult = { ok: true; value: SettingValue } | { ok: false; problem: InputProblem };

/** What the person typed → the value the API stores, checked like the API (`settingProblem`). */
export function fromInput(key: SettingKey, raw: string): InputResult {
  const unit = settingUnit(key);
  let value: SettingValue;
  if (unit === 'switch') value = raw === 'true';
  else if (unit === 'pincodes')
    // "492001, 492004" → ['492001', '492004']; commas, semicolons, spaces and new lines all separate.
    value = raw.split(/[\s,;]+/u).filter((n) => n !== '');
  else if (unit === 'phones')
    // "+91 98765 43210, +919…" → ['+919876543210', …]; spaces inside a number are ignored.
    value = raw
      .split(/[,;\n]/u)
      .map((n) => n.replace(/\s+/gu, ''))
      .filter((n) => n !== '');
  else {
    const text = raw.trim();
    if (text === '') {
      if (!isNullable(key)) return { ok: false, problem: 'type' };
      value = null;
    } else if (!/^\d{1,10}$/.test(text)) return { ok: false, problem: 'type' };
    else value = Number(text) * (unit === 'rupees' ? 100 : 1);
  }
  const problem = settingProblem(key, value);
  if (problem) return { ok: false, problem };
  return needsCoinGuard(key, value) ? { ok: false, problem: 'guard' } : { ok: true, value };
}

/** The saved value is not the registry's default: the row says so in one line ("Changed, default: Off"), else nothing. */
export function changedFrom(key: SettingKey, saved: SettingValue, fallback: SettingValue): boolean {
  return toInput(key, saved) !== toInput(key, fallback);
}

/** A sentence ends here unless the word before the stop is one of these. */
const SHORTENED = /(?:^|[\s(])(?:e\.g|i\.e|approx|vs|no|Rs)\.$/i;

/**
 * A help text as [the one sentence on the row, the rest behind "More"] (founder 2026-12-26: "this page has too much in one").
 * A full stop, question mark or danda followed by a space ends a sentence, so numbers such as ₹0.8631 stay whole.
 */
export function helpParts(help: string): [first: string, rest: string] {
  const end = /[.!?।]\s+/g;
  for (let hit = end.exec(help); hit; hit = end.exec(help)) {
    const first = help.slice(0, hit.index + 1);
    if (!SHORTENED.test(first)) return [first, help.slice(hit.index + hit[0].length).trim()];
  }
  return [help, ''];
}
