import { describe, expect, it } from 'vitest';
import { ustaadDefaults } from '../src/ustaad/settings';
import {
  USTAAD_WA_EVENT,
  USTAAD_WA_KINDS,
  USTAAD_WA_WORDS,
  ustaadWaSettingsFrom,
  ustaadWhatsAppDecision,
  type UstaadWaInput,
  type UstaadWaSettings,
} from '../src/ustaad/whatsapp-policy';
import { WHATSAPP_TEMPLATES } from '../src/whatsapp';

const S: UstaadWaSettings = ustaadWaSettingsFrom(ustaadDefaults());
/** IST wall clock to a Date (IST = UTC+5:30, no daylight saving). */
const ist = (iso: string): Date => new Date(`${iso}+05:30`);

function input(over: Partial<UstaadWaInput> & { now: Date }): UstaadWaInput {
  return {
    kind: 'message_request',
    settings: S,
    sent: [],
    lastActiveAt: null,
    pendingCount: 1,
    lastEventAt: over.now,
    ...over,
  };
}

describe('Mechanic Network WhatsApp policy: defaults and catalogue', () => {
  it('uses the founder defaults', () => {
    expect(S).toEqual({
      enabled: true,
      requestCooldownH: 6,
      answerCooldownH: 3,
      activeSkipMin: 15,
      dailyCap: 3,
      quietEnabled: true,
      quietStartH: 21,
      quietEndH: 8,
    });
  });
  it('maps each kind to a catalogue template and has words for every code in both languages', () => {
    for (const k of USTAAD_WA_KINDS) expect(WHATSAPP_TEMPLATES[USTAAD_WA_EVENT[k]], k).toBeDefined();
    const all: { en: string; hi: string }[] = [
      ...Object.values(USTAAD_WA_WORDS.reason),
      ...Object.values(USTAAD_WA_WORDS.notice),
    ];
    for (const words of all) {
      expect(words.en.length).toBeGreaterThan(0);
      expect(words.hi.length).toBeGreaterThan(0);
    }
  });
});

describe('chatty kinds (message request, question answered)', () => {
  it('sends the first event of the day at once, with its count', () => {
    const now = ist('2026-12-01T12:00:00');
    expect(ustaadWhatsAppDecision(input({ now, pendingCount: 1 }))).toEqual({
      action: 'send',
      count: 1,
      reason: 'ok',
    });
  });

  it('holds an event inside the per-kind cooldown until it ends (6 h requests, 3 h answers)', () => {
    const now = ist('2026-12-01T12:00:00');
    const sent = [{ kind: 'message_request' as const, at: ist('2026-12-01T10:00:00') }];
    expect(ustaadWhatsAppDecision(input({ now, sent }))).toEqual({
      action: 'hold',
      until: ist('2026-12-01T16:00:00'),
      reason: 'cooldown',
    });
    const answered = [{ kind: 'question_answered' as const, at: ist('2026-12-01T10:00:00') }];
    expect(ustaadWhatsAppDecision(input({ now, kind: 'question_answered', sent: answered }))).toEqual({
      action: 'hold',
      until: ist('2026-12-01T13:00:00'),
      reason: 'cooldown',
    });
  });

  it('a send of another kind does not start this kind cooldown', () => {
    const now = ist('2026-12-01T12:00:00');
    const sent = [{ kind: 'question_answered' as const, at: ist('2026-12-01T11:00:00') }];
    expect(ustaadWhatsAppDecision(input({ now, sent })).action).toBe('send');
  });

  it('at the end of the cooldown sends ONE message carrying the counted events', () => {
    const sent = [{ kind: 'message_request' as const, at: ist('2026-12-01T10:00:00') }];
    const at = ist('2026-12-01T16:00:00');
    expect(
      ustaadWhatsAppDecision(
        input({ now: at, sent, pendingCount: 4, lastEventAt: ist('2026-12-01T15:00:00') }),
      ),
    ).toEqual({ action: 'send', count: 4, reason: 'ok' });
  });

  it('sends nothing when the member opened the network after the last event', () => {
    const now = ist('2026-12-01T16:00:00');
    expect(
      ustaadWhatsAppDecision(
        input({
          now,
          pendingCount: 3,
          lastEventAt: ist('2026-12-01T15:00:00'),
          lastActiveAt: ist('2026-12-01T15:30:00'),
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'seen' });
  });

  it('skips while the member is in the app (last 15 min), not after', () => {
    const now = ist('2026-12-01T12:00:00');
    const base = { now, lastEventAt: ist('2026-12-01T11:50:00') };
    expect(ustaadWhatsAppDecision(input({ ...base, lastActiveAt: ist('2026-12-01T11:50:00') }))).toEqual({
      action: 'skip',
      reason: 'seen',
    });
    // Active 10 minutes ago but BEFORE the event: still in the app window.
    expect(
      ustaadWhatsAppDecision(
        input({ now, lastEventAt: ist('2026-12-01T12:00:00'), lastActiveAt: ist('2026-12-01T11:50:00') }),
      ),
    ).toEqual({ action: 'skip', reason: 'active_in_app' });
    expect(
      ustaadWhatsAppDecision(
        input({ now, lastEventAt: ist('2026-12-01T12:00:00'), lastActiveAt: ist('2026-12-01T11:44:59') }),
      ).action,
    ).toBe('send');
  });

  it('an active window of 0 minutes turns that rule off', () => {
    const now = ist('2026-12-01T12:00:00');
    const settings = { ...S, activeSkipMin: 0 };
    expect(
      ustaadWhatsAppDecision(input({ now, settings, lastActiveAt: ist('2026-12-01T11:59:59') })).action,
    ).toBe('send');
  });

  it('holds quiet hours (21:00 to 08:00 IST) to 08:00, edges included', () => {
    const at2100 = ist('2026-12-01T21:00:00');
    expect(ustaadWhatsAppDecision(input({ now: at2100 }))).toEqual({
      action: 'hold',
      until: ist('2026-12-02T08:00:00'),
      reason: 'quiet_hours',
    });
    expect(ustaadWhatsAppDecision(input({ now: ist('2026-12-01T20:59:59') })).action).toBe('send');
    expect(ustaadWhatsAppDecision(input({ now: ist('2026-12-02T03:00:00') }))).toEqual({
      action: 'hold',
      until: ist('2026-12-02T08:00:00'),
      reason: 'quiet_hours',
    });
    expect(ustaadWhatsAppDecision(input({ now: ist('2026-12-02T07:59:59') })).action).toBe('hold');
    expect(ustaadWhatsAppDecision(input({ now: ist('2026-12-02T08:00:00') })).action).toBe('send');
  });

  it('quiet hours can be switched off', () => {
    const settings = { ...S, quietEnabled: false };
    expect(ustaadWhatsAppDecision(input({ now: ist('2026-12-01T23:30:00'), settings })).action).toBe('send');
  });

  it('a cooldown that ends inside the quiet hours is pushed to 08:00', () => {
    const sent = [{ kind: 'message_request' as const, at: ist('2026-12-01T17:00:00') }];
    expect(ustaadWhatsAppDecision(input({ now: ist('2026-12-01T18:00:00'), sent }))).toEqual({
      action: 'hold',
      until: ist('2026-12-02T08:00:00'),
      reason: 'cooldown',
    });
  });

  it('caps the IST day at 3 and holds the rest to the next morning (the day boundary is IST midnight)', () => {
    const sent = [
      { kind: 'question_answered' as const, at: ist('2026-12-01T00:10:00') },
      { kind: 'message_request' as const, at: ist('2026-12-01T01:00:00') },
      { kind: 'verified' as const, at: ist('2026-12-01T02:00:00') },
    ];
    const now = ist('2026-12-01T20:00:00');
    expect(ustaadWhatsAppDecision(input({ now, sent }))).toEqual({
      action: 'hold',
      until: ist('2026-12-02T08:00:00'),
      reason: 'daily_cap',
    });
    // 23:59 IST the day before counts for that day, not the next.
    const yesterday = [
      { kind: 'question_answered' as const, at: ist('2026-11-30T23:59:00') },
      { kind: 'verified' as const, at: ist('2026-11-30T23:59:30') },
      { kind: 'verified' as const, at: ist('2026-11-30T23:59:40') },
    ];
    expect(ustaadWhatsAppDecision(input({ now: ist('2026-12-01T09:00:00'), sent: yesterday })).action).toBe(
      'send',
    );
    // 18:30 UTC is 00:00 IST the next day: a send at that instant belongs to the new IST day.
    const boundary = [
      { kind: 'question_answered' as const, at: new Date('2026-11-30T18:30:00Z') },
      { kind: 'verified' as const, at: new Date('2026-11-30T18:31:00Z') },
      { kind: 'verified' as const, at: new Date('2026-11-30T18:32:00Z') },
    ];
    expect(ustaadWhatsAppDecision(input({ now: ist('2026-12-01T09:00:00'), sent: boundary })).action).toBe(
      'hold',
    );
  });

  it('is skipped when staff switched network WhatsApp off', () => {
    const settings = { ...S, enabled: false };
    expect(ustaadWhatsAppDecision(input({ now: ist('2026-12-01T12:00:00'), settings }))).toEqual({
      action: 'skip',
      reason: 'disabled',
    });
  });

  it('honours edited thresholds', () => {
    const settings = { ...S, requestCooldownH: 1, dailyCap: 1, quietStartH: 22, quietEndH: 6 };
    const now = ist('2026-12-01T21:30:00');
    expect(ustaadWhatsAppDecision(input({ now, settings })).action).toBe('send');
    const sent = [{ kind: 'message_request' as const, at: ist('2026-12-01T09:00:00') }];
    expect(ustaadWhatsAppDecision(input({ now, settings, sent }))).toEqual({
      action: 'hold',
      until: ist('2026-12-02T06:00:00'),
      reason: 'daily_cap',
    });
  });
});

describe('urgent kinds (verified, verification update, account notice)', () => {
  for (const kind of ['verified', 'verification_update', 'account_notice'] as const) {
    it(`${kind}: ignores the per-kind cooldown, the active skip and the daily cap`, () => {
      const now = ist('2026-12-01T12:00:00');
      const sent = [
        { kind, at: ist('2026-12-01T11:59:00') },
        { kind: 'message_request' as const, at: ist('2026-12-01T01:00:00') },
        { kind: 'question_answered' as const, at: ist('2026-12-01T02:00:00') },
        { kind: 'message_request' as const, at: ist('2026-12-01T03:00:00') },
      ];
      expect(
        ustaadWhatsAppDecision(input({ now, kind, sent, lastActiveAt: ist('2026-12-01T11:59:00') })),
      ).toEqual({ action: 'send', count: 1, reason: 'urgent' });
    });

    it(`${kind}: waits for 08:00 in the quiet hours (not dropped)`, () => {
      expect(ustaadWhatsAppDecision(input({ now: ist('2026-12-01T22:00:00'), kind }))).toEqual({
        action: 'hold',
        until: ist('2026-12-02T08:00:00'),
        reason: 'quiet_hours',
      });
    });
  }

  it('a ban goes out at night too', () => {
    expect(
      ustaadWhatsAppDecision(input({ now: ist('2026-12-01T23:00:00'), kind: 'account_notice', ban: true })),
    ).toEqual({ action: 'send', count: 1, reason: 'urgent' });
  });

  it('never coalesces: a count above 1 is still one message about one decision', () => {
    expect(
      ustaadWhatsAppDecision(input({ now: ist('2026-12-01T12:00:00'), kind: 'verified', pendingCount: 5 })),
    ).toEqual({ action: 'send', count: 1, reason: 'urgent' });
  });

  it('is skipped when staff switched network WhatsApp off', () => {
    const settings = { ...S, enabled: false };
    expect(
      ustaadWhatsAppDecision(input({ now: ist('2026-12-01T12:00:00'), kind: 'verified', settings })).action,
    ).toBe('skip');
  });
});
