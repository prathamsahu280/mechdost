import { describe, expect, it } from 'vitest';
import { paperSavedNoticeKey } from '../src/lib/garage/paper-notice';

/**
 * Simulation r2 (2026-11-30): with every reminder channel off (the default since B6), saving a paper date said
 * "Reminder set" although nothing would ever be sent. The notice must say the date is saved and point to a channel.
 */
describe('paperSavedNoticeKey', () => {
  const off = { inApp: false, push: false, email: false, leadDays: 'standard' as const };
  it('says the date is saved and asks for a channel when every channel is off', () => {
    expect(paperSavedNoticeKey(off)).toBe('g_remSetNoChannel');
  });
  it('says the reminder is set when any channel is on', () => {
    expect(paperSavedNoticeKey({ ...off, inApp: true })).toBe('g_remSet');
    expect(paperSavedNoticeKey({ ...off, push: true })).toBe('g_remSet');
    expect(paperSavedNoticeKey({ ...off, email: true })).toBe('g_remSet');
  });
});
