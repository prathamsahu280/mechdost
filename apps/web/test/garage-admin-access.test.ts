import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Founder 2026-12-02: "admins can be given access to my garage aswell". Every signed-in account is also a customer
// on the API (implicit customer role), so My Garage only needed the page gate to let staff through too.
describe('My Garage page gate', () => {
  const src = readFileSync(join(__dirname, '..', 'src', 'components', 'garage', 'garage-page.tsx'), 'utf8');
  it('lets customers and admins in; other roles still get the not-a-customer card', () => {
    expect(src).not.toMatch(/session\.role !== 'customer'\)/);
    expect(src).toMatch(/GARAGE_ROLES\.has\(session\.role\)/);
    expect(src).toMatch(/new Set\(\['customer', 'admin'\]\)/);
  });
});
