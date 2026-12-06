import { describe, expect, it } from 'vitest';
import {
  classifyInbound,
  insideServiceWindow,
  waSenderToPhone,
  wantsHumanAgent,
} from '../src/whatsapp-autoreply';
import { settingProblem } from '../src/settings';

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
    expect(classifyInbound('unsupported', null)).toBe('ignore');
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
    expect(settingProblem('whatsapp.ai_handoff_pause_hours', 0)).toBe('range');
  });
});
