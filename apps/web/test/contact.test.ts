import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contactFor, EMPTY_COMPANY } from '@mechdost/shared/company';
import { BUILT_IN_CONTACT, whatsappLinkFor } from '@/lib/contact';
import { site, whatsappLink } from '@/lib/site';
import { workshopSupportLinks } from '@/lib/workshop-apply';

describe('support phone and WhatsApp number come from the admin settings (Q-AUDIT-1 item 7)', () => {
  it('the built-in numbers are the defaults until the admin fills them', () => {
    expect(contactFor(EMPTY_COMPANY, BUILT_IN_CONTACT)).toEqual({
      phone: site.supportPhone,
      phoneE164: site.supportPhoneE164,
      whatsapp: site.whatsappNumber,
    });
  });

  it("links use the admin's number when set", () => {
    const c = contactFor({ ...EMPTY_COMPANY, supportPhone: '9876543210' }, BUILT_IN_CONTACT);
    expect(whatsappLinkFor(c, 'Hi there')).toBe('https://wa.me/919876543210?text=Hi%20there');
    expect(workshopSupportLinks('Hi', c)).toEqual({
      whatsapp: 'https://wa.me/919876543210?text=Hi',
      tel: 'tel:+919876543210',
    });
    expect(whatsappLink('Hi')).toBe(`https://wa.me/${site.whatsappNumber}?text=Hi`);
  });

  it('no component reads the built-in number directly any more', () => {
    for (const f of [
      'src/components/site/footer.tsx',
      'src/components/portal/partner-gate.tsx',
      'src/components/portal/shop-empty.tsx',
      'src/components/delivery/parts.tsx',
      'src/components/delivery/agent-portal.tsx',
      'src/components/delivery/customer-delivery.tsx',
      'src/components/partner/partner-frame.tsx',
      'src/components/ui/policy-sections.tsx',
      'src/assistant/server-copy.ts',
    ])
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/site\.(supportPhone|whatsappNumber)/);
  });
});
