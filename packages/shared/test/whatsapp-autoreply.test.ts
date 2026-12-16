import { describe, expect, it } from 'vitest';
import {
  classifyInbound,
  cleanErrorCode,
  cleanUnsupportedType,
  WA_CANNOT_OPEN_MEDIA_ID,
  insideServiceWindow,
  isPhotoMessage,
  parseWaPickId,
  waPickId,
  waSenderToPhone,
  wantsHumanAgent,
} from '../src/whatsapp-autoreply';
import { OPERATIONAL_SETTINGS, isGlobalOnly, settingProblem } from '../src/settings';

describe('WhatsApp auto-reply rules (spec 18 "WhatsApp channel")', () => {
  it('replies only inside the 24-hour customer service window, with a 10-minute margin', () => {
    const at = new Date('2026-12-06T10:00:00Z');
    const plus = (ms: number) => new Date(at.getTime() + ms);
    expect(insideServiceWindow(at, plus(5_000))).toBe(true);
    expect(insideServiceWindow(at, plus(23 * 3_600_000))).toBe(true);
    expect(insideServiceWindow(at, plus(24 * 3_600_000 - 9 * 60_000))).toBe(false);
    expect(insideServiceWindow(at, plus(25 * 3_600_000))).toBe(false);
  });

  it('hands a short "agent" / "support" message to a person, in English, Hinglish and Hindi', () => {
    for (const t of [
      'agent',
      'Support',
      'talk to a human please',
      'insaan se baat karao',
      'एजेंट',
      'सहायता चाहिए',
    ])
      expect(wantsHumanAgent(t)).toBe(true);
    for (const t of [
      '',
      'does this battery support fast charging in my Activa 6G scooter',
      'battery price for Swift',
    ])
      expect(wantsHumanAgent(t)).toBe(false);
  });

  it('only typed text goes to the assistant; media gets the "please type" reply; reactions nothing', () => {
    expect(classifyInbound('text', 'hi')).toBe('text');
    expect(classifyInbound('text', '  ')).toBe('ignore');
    expect(classifyInbound('image', null)).toBe('media');
    expect(classifyInbound('audio', null)).toBe('media');
    expect(classifyInbound('reaction', null)).toBe('ignore');
    // Meta's "unsupported" is a real message we cannot open (a photo sent from WhatsApp Web, say): answered, never silent (2026-12-16).
    expect(classifyInbound('unsupported', null)).toBe('cannot_open');
    // A list pick arrives as `interactive`; the webhook stored its row id (or the row title) as the text.
    expect(classifyInbound('interactive', 'p:exide-mileage-mlm42')).toBe('text');
    expect(classifyInbound('interactive', null)).toBe('ignore');
  });

  it('list row ids are our own "p:<slug>" form; anything else is not a product pick (2026-12-07)', () => {
    expect(waPickId('exide-mileage-mlm42')).toBe('p:exide-mileage-mlm42');
    expect(parseWaPickId('p:exide-mileage-mlm42')).toBe('exide-mileage-mlm42');
    for (const forged of [
      'p:',
      'p:../admin',
      'p:Exide',
      'p:-x',
      'p:a b',
      'p:a/b',
      'x:exide',
      ' p:exide',
      'p:exide\n',
      `p:${'a'.repeat(121)}`,
      'p:https://evil.example',
    ])
      expect(parseWaPickId(forged), forged).toBeNull();
  });

  it('maps Meta sender ids to the account phone form', () => {
    expect(waSenderToPhone('919876543210')).toBe('+919876543210');
    expect(waSenderToPhone('0123')).toBeNull();
  });

  it('the test allowlist setting takes up to 10 numbers in +91… form', () => {
    expect(settingProblem('whatsapp.ai_autoreply_test_numbers', [])).toBeNull();
    expect(settingProblem('whatsapp.ai_autoreply_test_numbers', ['+919876543210'])).toBeNull();
    expect(settingProblem('whatsapp.ai_autoreply_test_numbers', ['9876543210'])).toBe('type');
    expect(settingProblem('whatsapp.ai_autoreply_test_numbers', 'x')).toBe('type');
    expect(
      settingProblem(
        'whatsapp.ai_autoreply_test_numbers',
        Array.from({ length: 11 }, (_, i) => `+9198765432${String(i).padStart(2, '0')}`),
      ),
    ).toBe('range');
    expect(settingProblem('whatsapp.ai_autoreply', true)).toBeNull();
    // 0 = never pause after a hand-off (founder 2026-12-07); over a week is refused.
    expect(settingProblem('whatsapp.ai_handoff_pause_hours', 0)).toBeNull();
    expect(settingProblem('whatsapp.ai_handoff_pause_hours', 169)).toBe('range');
    expect(settingProblem('whatsapp.ai_tickets', false)).toBeNull();
  });
});

describe('photo lookup routing (founder 2026-12-14; spec 18 "Photo lookup")', () => {
  const on = (mime: string | null, mediaId: string | null = '1234567890123456') => ({
    enabled: true,
    mime,
    mediaId,
  });

  it('a JPEG, PNG or WebP image goes to the photo lookup while the switch is on', () => {
    for (const mime of ['image/jpeg', 'image/png', 'image/webp'])
      expect(classifyInbound('image', null, on(mime))).toBe('photo');
    expect(classifyInbound('image', 'price?', on('image/jpeg; charset=x'))).toBe('photo');
  });

  it('switch off keeps the old "please type" reply for every image', () => {
    expect(classifyInbound('image', null, { ...on('image/jpeg'), enabled: false })).toBe('media');
    expect(classifyInbound('image', null)).toBe('media');
  });

  it('refuses types we cannot read: gif, heic, pdf, video, missing or odd media ids', () => {
    for (const mime of ['image/gif', 'image/heic', 'application/pdf', null])
      expect(classifyInbound('image', null, on(mime))).toBe('media');
    expect(classifyInbound('video', null, on('image/jpeg'))).toBe('media');
    expect(classifyInbound('image', null, on('image/jpeg', null))).toBe('media');
    expect(classifyInbound('image', null, on('image/jpeg', 'a/../b'))).toBe('media');
  });

  it('a document counts only when its type is a supported image', () => {
    expect(isPhotoMessage('document', 'image/png')).toBe(true);
    expect(isPhotoMessage('document', 'application/pdf')).toBe(false);
    expect(classifyInbound('document', null, on('image/webp'))).toBe('photo');
    expect(classifyInbound('document', null, on('application/pdf'))).toBe('media');
  });
});

describe('1-day delivery PIN codes and sign-up invite cap settings (founder 2026-12-15)', () => {
  it('default to the five Raipur PIN codes and three invites, global only', () => {
    expect(OPERATIONAL_SETTINGS['delivery.one_day_pincodes'].default).toEqual([
      '492001',
      '492004',
      '492006',
      '492007',
      '492099',
    ]);
    expect(OPERATIONAL_SETTINGS['whatsapp.ai_signup_invites_max'].default).toBe(3);
    expect(isGlobalOnly('delivery.one_day_pincodes')).toBe(true);
  });
  it('validates 6-digit PIN codes, no repeats, at most 20', () => {
    const key = 'delivery.one_day_pincodes';
    expect(settingProblem(key, [])).toBeNull();
    expect(settingProblem(key, ['492001'])).toBeNull();
    expect(settingProblem(key, ['49200'])).toBe('type');
    expect(settingProblem(key, ['012345'])).toBe('type');
    expect(settingProblem(key, [492001])).toBe('type');
    expect(settingProblem(key, 'x')).toBe('type');
    expect(settingProblem(key, ['492001', '492001'])).toBe('range');
    expect(
      settingProblem(
        key,
        Array.from({ length: 21 }, (_, i) => String(492001 + i)),
      ),
    ).toBe('range');
  });
  it('the invite cap is 0 to 10', () => {
    expect(settingProblem('whatsapp.ai_signup_invites_max', 3)).toBeNull();
    expect(settingProblem('whatsapp.ai_signup_invites_max', 11)).toBe('range');
  });
});

describe('a message we cannot open (founder 2026-12-16: some messages arrive as "unsupported")', () => {
  it.each([
    'image',
    'media_placeholder',
    'gif',
    'poll_creation',
    'group_invite',
    'order',
    'product',
    'list',
    'location',
    'interactive',
    'photo_from_web',
    'something_new',
  ])('unsupported.type "%s" is a real message we cannot open', (kind) => {
    expect(classifyInbound('unsupported', null, undefined, { type: kind, code: 131051 })).toBe('cannot_open');
  });
  it.each([
    'edit',
    'pin',
    'keep_in_chat',
    'poll_update',
    'reaction',
    'link_preview',
    'hsm',
    'button',
    'errors',
  ])('unsupported.type "%s" is an action on an earlier message: never answered', (kind) => {
    expect(classifyInbound('unsupported', null, undefined, { type: kind, code: 131051 })).toBe('ignore');
    expect(classifyInbound('unsupported', null, undefined, { type: kind.toUpperCase(), code: null })).toBe(
      'ignore',
    );
  });
  it('a missing or unknown type is answered too (code 131051 / 131060 or nothing at all)', () => {
    expect(classifyInbound('unsupported', null, undefined, null)).toBe('cannot_open');
    expect(classifyInbound('unsupported', null, undefined, { type: null, code: 131060 })).toBe('cannot_open');
    expect(classifyInbound('unsupported', null)).toBe('cannot_open');
  });
  it('normal voice notes, videos and stickers keep the "please type" reply; reactions stay silent', () => {
    for (const type of ['audio', 'voice', 'video', 'sticker', 'document'])
      expect(classifyInbound(type, null)).toBe('media');
    expect(classifyInbound('reaction', null)).toBe('ignore');
    expect(classifyInbound('edit', null)).toBe('ignore');
    expect(classifyInbound('errors', null)).toBe('ignore');
  });
  it('only a short, safe type code and a plausible error code are kept', () => {
    expect(cleanUnsupportedType('Media_Placeholder')).toBe('media_placeholder');
    expect(cleanUnsupportedType('x'.repeat(41))).toBeNull();
    expect(cleanUnsupportedType('a b')).toBeNull();
    expect(cleanUnsupportedType('<script>')).toBeNull();
    expect(cleanUnsupportedType(7)).toBeNull();
    expect(cleanUnsupportedType(undefined)).toBeNull();
    expect(cleanErrorCode(131051)).toBe(131051);
    expect(cleanErrorCode('131051')).toBeNull();
    expect(cleanErrorCode(-1)).toBeNull();
    expect(cleanErrorCode(1e12)).toBeNull();
    expect(cleanErrorCode(undefined)).toBeNull();
  });
  it('the reply job is marked with a code, not a word the customer wrote', () => {
    expect(WA_CANNOT_OPEN_MEDIA_ID).toMatch(/^[a-z_]+$/u);
  });
});
