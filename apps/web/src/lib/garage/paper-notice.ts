import type { ReminderPrefsDto } from './types';

/**
 * The notice after a paper date is saved. "Reminder set" only when a channel is on; with every channel off (the
 * default) nothing would be sent, so the notice says the date is saved and points to the Reminders tab (simulation
 * r2, 2026-11-30).
 */
export function paperSavedNoticeKey(prefs: ReminderPrefsDto): 'g_remSet' | 'g_remSetNoChannel' {
  return prefs.inApp || prefs.push || prefs.email ? 'g_remSet' : 'g_remSetNoChannel';
}
