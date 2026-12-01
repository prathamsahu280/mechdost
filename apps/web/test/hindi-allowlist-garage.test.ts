import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Audit 2026-12-01 (ACC-MYGARAGE-ADD, /hi): brand and model names in the add-vehicle sheet were flagged as English.
 * Since the vehicle catalogue (founder 2026-12-01) the names come from the catalogue, not a hard-coded list: the picker
 * and the admin panel declare a Latin brand or model name `lang="en"` (allowed on /hi, hard rule 10), which the Hindi
 * coverage gate skips, so no generic word ever needs the allowlist.
 */
const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');

describe('vehicle names on /hi', () => {
  it('the picker marks a Latin make or model name as English', () => {
    expect(src('components/vehicles/vehicle-picker.tsx')).toMatch(/lang=\{[^}]*'en'\}/);
  });
  it('the admin vehicles panel marks names as English', () => {
    expect(src('components/portal/admin-vehicles-api.tsx')).toContain('<span lang="en">');
  });
});
