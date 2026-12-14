/** `ustaad.media` message key for a failed "my choices" save: a membership changed on another device says so (audit 2026-12-09). */
export function choicesSaveErrorKey(code: string): 'choicesStale' | 'voiceConsentFailed' {
  return code === 'STALE_MEMBER' ? 'choicesStale' : 'voiceConsentFailed';
}
