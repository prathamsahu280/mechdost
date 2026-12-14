import { describe, expect, it } from 'vitest';
import { cleanCompany, contactFor, COMPANY_FIELDS, EMPTY_COMPANY } from '../src/company';

const BUILT_IN = { phone: '7978776551', phoneE164: '+917978776551', whatsapp: '917978776551' };

describe('support phone and WhatsApp number are admin settings (Q-AUDIT-1 item 7, hard rule 8)', () => {
  it('are company fields, empty by default', () => {
    expect(COMPANY_FIELDS).toContain('supportPhone');
    expect(COMPANY_FIELDS).toContain('supportWhatsapp');
    expect(EMPTY_COMPANY.supportPhone).toBe('');
  });

  it('keep the built-in numbers until the admin fills them', () => {
    expect(contactFor(EMPTY_COMPANY, BUILT_IN)).toEqual(BUILT_IN);
  });

  it('accept 10 digits or +91 forms, with spaces and dashes', () => {
    const r = cleanCompany({ supportPhone: ' 98765-43210 ', supportWhatsapp: '+91 91234 56789' });
    expect(r.ok && r.details.supportPhone).toBe('9876543210');
    expect(r.ok && r.details.supportWhatsapp).toBe('9123456789');
    expect(cleanCompany({ supportPhone: '12345' })).toEqual({
      ok: false,
      field: 'supportPhone',
      problem: 'format',
    });
    expect(cleanCompany({ supportWhatsapp: '5876543210' })).toEqual({
      ok: false,
      field: 'supportWhatsapp',
      problem: 'format',
    });
  });

  it('derives tel, E.164 and wa.me forms; WhatsApp follows the support phone unless set', () => {
    const phoneOnly = { ...EMPTY_COMPANY, supportPhone: '9876543210' };
    expect(contactFor(phoneOnly, BUILT_IN)).toEqual({
      phone: '9876543210',
      phoneE164: '+919876543210',
      whatsapp: '919876543210',
    });
    const both = { ...phoneOnly, supportWhatsapp: '9123456789' };
    expect(contactFor(both, BUILT_IN)).toEqual({
      phone: '9876543210',
      phoneE164: '+919876543210',
      whatsapp: '919123456789',
    });
    const waOnly = { ...EMPTY_COMPANY, supportWhatsapp: '9123456789' };
    expect(contactFor(waOnly, BUILT_IN)).toEqual({ ...BUILT_IN, whatsapp: '919123456789' });
  });
});
