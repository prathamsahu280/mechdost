import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_WELCOME_ORDER,
  MECHANIC_WELCOME,
  WELCOME_DEFAULT_ON_KEYS,
  WELCOME_TEMPLATE_KEYS,
} from '../src/account-welcome';
import { WHATSAPP_TEMPLATES } from '../src/whatsapp';

/**
 * Every welcome template goes through the same gates (review 2026-12-17): default off, never switched on by "enable all", the
 * send-time category re-check, once per account. The gates derive from ONE list; this fails when an `account.*` welcome is added
 * to the catalogue without being in it.
 */
describe('welcome gates', () => {
  const accountKeys = Object.keys(WHATSAPP_TEMPLATES).filter((k) => k.startsWith('account.'));

  it('every account.* catalogue key is in the one welcome list, and the list names only catalogue keys', () => {
    expect([...WELCOME_TEMPLATE_KEYS].sort()).toEqual(accountKeys.sort());
  });

  it('the customer order is part of the list, starts with the picture welcome, and never holds the mechanic welcome', () => {
    for (const k of CUSTOMER_WELCOME_ORDER) expect(WELCOME_TEMPLATE_KEYS).toContain(k);
    expect(CUSTOMER_WELCOME_ORDER[0]).toBe('account.welcome_photo');
    expect(CUSTOMER_WELCOME_ORDER as readonly string[]).not.toContain(MECHANIC_WELCOME);
    expect(WELCOME_TEMPLATE_KEYS).toContain(MECHANIC_WELCOME);
  });

  it('"enable all" is built from the list, so it can never switch a welcome on', () => {
    const src = readFileSync(
      fileURLToPath(new URL('../../db/scripts/wa-enable-all.ts', import.meta.url)),
      'utf8',
    );
    expect(src).toContain('new Set<string>(WELCOME_TEMPLATE_KEYS)');
  });

  it('only the utility picture welcome starts on; it comes after the marketing welcomes and before the plain one', () => {
    expect([...WELCOME_DEFAULT_ON_KEYS]).toEqual(['account.ready_photo']);
    const order = [...CUSTOMER_WELCOME_ORDER];
    expect(order.indexOf('account.ready_photo')).toBeGreaterThan(order.indexOf('account.welcome'));
    expect(order.indexOf('account.ready_photo')).toBeLessThan(order.indexOf('account.ready'));
    const src = readFileSync(
      fileURLToPath(new URL('../../db/scripts/wa-enable-all.ts', import.meta.url)),
      'utf8',
    );
    expect(src).toContain('LEFT_OFF.delete(k)');
  });
});
