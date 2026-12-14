import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANDMARK_MAX } from '@mechdost/shared/account';

const src = (p: string) => readFileSync(p, 'utf8');

describe('one landmark limit everywhere (Q-AUDIT-1 item 6)', () => {
  it('the shared limit is 120, as checkout, quotes and applications already accepted', () => {
    expect(LANDMARK_MAX).toBe(120);
  });
  it('no form or API route repeats its own landmark number', () => {
    expect(src('src/components/ui/address-fields.tsx')).toMatch(/landmarkMax = LANDMARK_MAX/);
    for (const f of [
      'src/components/commerce/checkout-form.tsx',
      'src/components/partners/seller-application-form.tsx',
      'src/components/quotes/quote-request-form-api.tsx',
      'src/components/quotes/quote-request-form.tsx',
    ])
      expect(src(f), f).not.toMatch(/landmarkMax=\{\d+\}/);
    expect(src('src/components/account/account-area.tsx')).not.toMatch(/text\('landmark'\)\.slice\(0, 100\)/);
    expect(src('../api/src/routes/checkout.ts')).toMatch(/landmark: Text\(1, LANDMARK_MAX\)/);
  });
});
