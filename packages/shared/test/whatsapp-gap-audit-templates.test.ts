/**
 * The gap-audit WhatsApp templates (founder 2026-12-13: "look if we need more messages"; spec 10 "WhatsApp gap audit"):
 * utility, codes only (never a name, amount, phone or free text), English and Hindi bodies that pass the body checks and
 * Meta's offline rules, and every `{{n}}` filled by a fixed-list or code param.
 */
import { describe, expect, it } from 'vitest';
import en from '../src/notify-templates/en.json';
import hi from '../src/notify-templates/hi.json';
import {
  WHATSAPP_TEMPLATES,
  placeholderProblem,
  utilityTemplateProblem,
  whatsAppParamProblem,
  type WhatsAppTemplateKey,
} from '../src/whatsapp';
import { buildMetaTemplates, metaTemplateProblems, whatsAppBodyText } from '../src/whatsapp-meta';

const KEYS = [
  'order.refund_processed',
  'service.refund_processed',
  'service.closed',
  'partner.order_cancelled',
  'partner.new_service_request',
  'staff.roadside_to_route',
] as const satisfies readonly WhatsAppTemplateKey[];

const CODE_PARAMS = new Set(['orderCode', 'requestCode']);

describe('gap-audit WhatsApp templates', () => {
  it('are utility templates with one code param and the right audience', () => {
    const audience = {
      'order.refund_processed': 'customer',
      'service.refund_processed': 'customer',
      'service.closed': 'customer',
      'partner.order_cancelled': 'partner',
      'partner.new_service_request': 'partner',
      'staff.roadside_to_route': 'staff_alert',
    } as const;
    for (const key of KEYS) {
      const t = WHATSAPP_TEMPLATES[key];
      expect(t.category, key).toBe('utility');
      expect(t.audience, key).toBe(audience[key]);
      expect(t.params, key).toHaveLength(1);
      expect(CODE_PARAMS.has(t.params[0]), key).toBe(true);
      // A staff alert without an action carries no quick reply and no signed token.
      expect('action' in t, key).toBe(false);
    }
  });

  it('have utility-safe English and Hindi bodies with matching placeholders, never starting or ending on a variable', () => {
    for (const key of KEYS) {
      const t = WHATSAPP_TEMPLATES[key];
      for (const locale of ['en', 'hi'] as const) {
        const body = whatsAppBodyText(key, locale);
        const id = `${key} ${locale}`;
        expect(body, id).not.toBe('');
        expect(utilityTemplateProblem(body), id).toBeNull();
        expect(placeholderProblem(body, t.params.length), id).toBeNull();
        expect(body.trim(), id).not.toMatch(/^\{\{|\}\}[\s.!?।]*$/);
        // No amount, phone or delivery-code wording leaks into a lock-screen message.
        expect(body, id).not.toMatch(/₹|Rs\.? ?\d|\b(OTP|PIN|password)\b/i);
      }
      expect(whatsAppBodyText(key, 'hi'), key).toMatch(/[\u0900-\u097F]/);
    }
    expect(en.partner.order_cancelled).toContain('{{1}}');
    expect(hi.service.closed).toContain('{{1}}');
  });

  it('pass Meta offline rules in both languages; buttons are a link only (static for partners and staff)', () => {
    const built = buildMetaTemplates().filter((b) => (KEYS as readonly string[]).includes(b.key));
    expect(built).toHaveLength(KEYS.length * 2);
    for (const b of built) {
      expect(metaTemplateProblems(b.payload), `${b.payload.name}/${b.payload.language}`).toEqual([]);
      const buttons = b.payload.components.find((c) => c.type === 'BUTTONS');
      expect(buttons?.type === 'BUTTONS' && buttons.buttons.map((x) => x.type)).toEqual(['URL']);
      if (buttons?.type === 'BUTTONS' && buttons.buttons[0]?.type === 'URL') {
        const dynamic =
          b.key.startsWith('order.') || b.key === 'service.refund_processed' || b.key === 'service.closed';
        expect(buttons.buttons[0].url.includes('{{1}}'), b.payload.name).toBe(dynamic);
      }
    }
  });

  it('have unique Meta names and sample values that pass the param check', () => {
    const names = Object.values(WHATSAPP_TEMPLATES).map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const b of buildMetaTemplates().filter((x) => (KEYS as readonly string[]).includes(x.key))) {
      const body = b.payload.components.find((c) => c.type === 'BODY');
      for (const v of body?.type === 'BODY' ? (body.example?.body_text[0] ?? []) : [])
        expect(whatsAppParamProblem(v)).toBeNull();
    }
  });
});
