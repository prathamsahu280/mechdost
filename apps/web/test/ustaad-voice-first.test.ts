import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { USTAAD_CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/ustaad/analytics';
import { USTAAD_SETTINGS } from '@mechdost/shared/ustaad/settings';
import { MeResponseDto } from '@mechdost/shared/ustaad/dto/members';
import {
  appendDictated,
  CLOUD_MAX_SECONDS,
  CLOUD_MIN_CLIP_MS,
  cloudClipWorthSending,
  cloudProblemFor,
  cloudSecondsLeft,
  cloudShowLeft,
  dictationErrorKind,
  dictationSupported,
  speechLangFor,
  wordCount,
} from '../src/lib/ustaad/dictation';
import { voicePrefsFrom } from '../src/lib/ustaad/voice-prefs';
import { sectionOfKey } from '../src/lib/admin-ustaad-view';

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('dictation helpers (founder 2026-12-08: voice first)', () => {
  it('speaks Hindi on /hi and Indian English on /en', () => {
    expect(speechLangFor('hi')).toBe('hi-IN');
    expect(speechLangFor('en')).toBe('en-IN');
    expect(speechLangFor('xx')).toBe('en-IN');
  });

  it('adds what was said after the typed text with one space, never doubling spaces', () => {
    expect(appendDictated('', 'clutch slipping')).toBe('clutch slipping');
    expect(appendDictated('Swift', 'clutch slipping')).toBe('Swift clutch slipping');
    expect(appendDictated('Swift ', '  clutch  ')).toBe('Swift clutch');
    expect(appendDictated('Swift\n', 'clutch')).toBe('Swift\nclutch');
    expect(appendDictated('Swift', '   ')).toBe('Swift');
  });

  it('never goes past the field limit', () => {
    expect(appendDictated('abcd', 'efghij', 8)).toBe('abcd efg');
    expect(appendDictated('abcdefgh', 'more', 8)).toBe('abcdefgh');
  });

  it('counts words for analytics (a count only, never the text)', () => {
    expect(wordCount('')).toBe(0);
    expect(wordCount(' clutch  plate  ')).toBe(2);
    expect(wordCount('क्लच प्लेट घिस गई')).toBe(4);
  });

  it('maps browser errors to a short code set', () => {
    expect(dictationErrorKind('not-allowed')).toBe('denied');
    expect(dictationErrorKind('service-not-allowed')).toBe('denied');
    expect(dictationErrorKind('audio-capture')).toBe('denied');
    expect(dictationErrorKind('no-speech')).toBe('no_speech');
    expect(dictationErrorKind('aborted')).toBe('aborted');
    expect(dictationErrorKind('network')).toBe('error');
    expect(dictationErrorKind('language-not-supported')).toBe('unsupported');
    expect(dictationErrorKind('something-new')).toBe('error');
  });

  it('is supported only where the browser has a speech recogniser', () => {
    expect(dictationSupported({})).toBe(false);
    expect(dictationSupported({ SpeechRecognition: Function })).toBe(true);
    expect(dictationSupported({ webkitSpeechRecognition: Function })).toBe(true);
  });
});

describe('admin switches: voice first layout and dictation', () => {
  it('voice first is on, Speak to type OFF by default (Q-VOICE-1), both in the Posts section', () => {
    expect(USTAAD_SETTINGS['ustaad.media.voice_first']).toEqual({ kind: 'boolean', default: true });
    // The 2026-11-26 "no speech-to-text" ruling stands until the founder answers Q-VOICE-1.
    expect(USTAAD_SETTINGS['ustaad.media.dictation']).toEqual({ kind: 'boolean', default: false });
    expect(sectionOfKey('ustaad.media.voice_first')).toBe('posts');
    expect(sectionOfKey('ustaad.media.dictation')).toBe('posts');
  });

  it('labels and help exist in English and Hindi', () => {
    for (const msgs of [en, hi]) {
      const ns = (msgs as unknown as { ustaad: { admin: Record<string, string> } }).ustaad.admin;
      expect(ns.lbl_media_voice_first).toBeTruthy();
      expect(ns.help_media_voice_first).toBeTruthy();
      expect(ns.lbl_media_dictation).toBeTruthy();
      expect(ns.help_media_dictation).toBeTruthy();
    }
  });

  it('the membership answer carries them; a missing value means the defaults (layout on, Speak to type off)', () => {
    const parsed = MeResponseDto.parse({
      member: null,
      staffPreview: true,
      voice: { first: false, dictation: true },
    });
    expect(voicePrefsFrom(parsed)).toEqual({ first: false, dictation: false, cloud: false });
    expect(voicePrefsFrom({ voice: { first: true, dictation: false } })).toEqual({
      first: true,
      dictation: false,
      cloud: false,
    });
    expect(voicePrefsFrom({ voice: { first: true, dictation: true } })).toEqual({
      first: true,
      dictation: true,
      cloud: false,
    });
    // Sarvam AI path (founder 2026-12-20): only while voice first and Speak to type are both on.
    expect(voicePrefsFrom({ voice: { first: true, dictation: true, cloud: true } }).cloud).toBe(true);
    expect(voicePrefsFrom({ voice: { first: true, dictation: false, cloud: true } }).cloud).toBe(false);
    expect(voicePrefsFrom({ voice: { first: false, dictation: true, cloud: true } }).cloud).toBe(false);
    expect(voicePrefsFrom(MeResponseDto.parse({ member: null, staffPreview: true }))).toEqual({
      first: true,
      dictation: false,
      cloud: false,
    });
    expect(voicePrefsFrom(null)).toEqual({ first: true, dictation: false, cloud: false });
  });
});

describe('analytics: ustaad_voice_* (spec 12; codes and counts only)', () => {
  it('start, stop, used and fallback are in the client catalogue', () => {
    const started = USTAAD_CLIENT_EVENT_SCHEMAS.ustaad_voice_started;
    expect(started.safeParse({ screen: 'search', mode: 'dictation' }).success).toBe(true);
    expect(started.safeParse({ screen: 'search', mode: 'dictation', text: 'x' }).success).toBe(false);
    expect(
      USTAAD_CLIENT_EVENT_SCHEMAS.ustaad_voice_stopped.safeParse({
        screen: 'message',
        mode: 'note',
        reason: 'user',
        seconds: 4,
      }).success,
    ).toBe(true);
    expect(
      USTAAD_CLIENT_EVENT_SCHEMAS.ustaad_voice_used.safeParse({
        screen: 'answer',
        mode: 'dictation',
        words: 7,
      }).success,
    ).toBe(true);
    expect(
      USTAAD_CLIENT_EVENT_SCHEMAS.ustaad_voice_fallback.safeParse({
        screen: 'job_post',
        to: 'keyboard',
        reason: 'unsupported',
      }).success,
    ).toBe(true);
  });
});

describe('voice first in the screens (guards)', () => {
  it('the speech engine is never in a page bundle: only a dynamic import loads it', () => {
    const btn = src('components/ustaad/media/dictate-button.tsx');
    expect(btn).toMatch(/import\(['"]@\/lib\/ustaad\/dictation-engine['"]\)/);
    expect(btn).not.toMatch(/^import (?!type ).*dictation-engine/m);
  });

  it('every network typing screen offers the mic', () => {
    for (const p of [
      'components/ustaad/qa/ask-composer.tsx',
      'components/ustaad/qa/question-thread.tsx',
      'components/ustaad/feed/composer.tsx',
      'components/ustaad/discover/suggest-box.tsx',
      'components/ustaad/jobs/job-post-form.tsx',
      'components/ustaad/messages/new-thread.tsx',
    ]) {
      expect(src(p), p).toContain('<DictateButton');
    }
  });

  it('Speak to type renders nothing unless the switch is on, and the hook starts from the off default', () => {
    const btn = src('components/ustaad/media/dictate-button.tsx');
    // Off = no element at all (no reserved space, no layout shift): the early return comes before any markup.
    expect(btn).toMatch(
      /if \(!prefs\.dictation \|\| \(hideWhenUnsupported && supported === false\)\) return null;/,
    );
    expect(src('lib/ustaad/voice-prefs.ts')).toMatch(/useState<VoicePrefs>\(DEFAULT\)/);
    expect(src('lib/ustaad/voice-prefs.ts')).toMatch(
      /const DEFAULT: VoicePrefs = \{ first: true, dictation: false, cloud: false \};/,
    );
    // Discover keeps its normal Search button when the mic is off.
    expect(src('components/ustaad/discover/discover-view.tsx')).toMatch(/className=\{mic \?/);
  });

  it('the composer bars use a 56 px mic slot when voice first is on', () => {
    expect(src('components/ustaad/messages/composer.tsx')).toContain('size-14');
    expect(src('components/ustaad/feed/comments-sheet.tsx')).toContain('size-14');
  });

  it('copy exists in English and Hindi', () => {
    const keys = [
      'speak',
      'stop',
      'listening',
      'added',
      'heard',
      'noSpeech',
      'denied',
      'useKeyboard',
      'privacy',
    ];
    for (const msgs of [en, hi]) {
      const v = (msgs as unknown as { ustaad: { voice: Record<string, string> } }).ustaad.voice;
      for (const k of keys) expect(v[k], k).toBeTruthy();
    }
    expect((hi as unknown as { ustaad: { voice: Record<string, string> } }).ustaad.voice.speak).toBe(
      'बोलकर लिखें',
    );
  });
});

describe('Speak to type through Sarvam AI (founder 2026-12-20)', () => {
  it('counts down from 30 s and never goes below 0', () => {
    expect(CLOUD_MAX_SECONDS).toBe(30);
    expect(cloudSecondsLeft(0)).toBe(30);
    expect(cloudSecondsLeft(1500)).toBe(29);
    expect(cloudSecondsLeft(29_999)).toBe(1);
    expect(cloudSecondsLeft(30_000)).toBe(0);
    expect(cloudSecondsLeft(45_000)).toBe(0);
  });

  it('never sends an empty or very short clip (under 0.7 s)', () => {
    expect(CLOUD_MIN_CLIP_MS).toBe(700);
    expect(cloudClipWorthSending(699, 3)).toBe(false);
    expect(cloudClipWorthSending(700, 3)).toBe(true);
    expect(cloudClipWorthSending(5000, 0)).toBe(false);
  });

  it('maps the API refusals: 404 = server path off, caps get their own words', () => {
    expect(cloudProblemFor(404, 'NOT_FOUND')).toBe('off');
    expect(cloudProblemFor(429, 'DICTATION_DAILY_LIMIT')).toBe('limit');
    expect(cloudProblemFor(429, 'DICTATION_BUDGET')).toBe('budget');
    expect(cloudProblemFor(429, 'RATE_LIMITED')).toBe('failed');
    expect(cloudProblemFor(502, 'DICTATION_UNAVAILABLE')).toBe('failed');
  });

  it('shows the clips left today only when few are left', () => {
    expect(cloudShowLeft(19)).toBe(false);
    expect(cloudShowLeft(4)).toBe(false);
    expect(cloudShowLeft(3)).toBe(true);
    expect(cloudShowLeft(0)).toBe(true);
  });

  it('the new admin settings exist with the founder defaults and labels in both languages', () => {
    expect(USTAAD_SETTINGS['ustaad.media.dictation_per_member_day']).toMatchObject({
      kind: 'int',
      default: 20,
    });
    expect(USTAAD_SETTINGS['ustaad.media.dictation_daily_minutes']).toMatchObject({
      kind: 'int',
      default: 120,
    });
    expect(sectionOfKey('ustaad.media.dictation_per_member_day')).toBe('posts');
    for (const msgs of [en, hi]) {
      const ns = (msgs as unknown as { ustaad: { admin: Record<string, string> } }).ustaad.admin;
      for (const k of ['media_dictation_per_member_day', 'media_dictation_daily_minutes']) {
        expect(ns[`lbl_${k}`]).toBeTruthy();
        expect(ns[`help_${k}`]).toBeTruthy();
      }
      const v = (msgs as unknown as { ustaad: { voice: Record<string, string> } }).ustaad.voice;
      for (const k of ['privacyCloud', 'cloudListening', 'sending', 'tooShort', 'limit', 'budget', 'left'])
        expect(v[k]).toBeTruthy();
    }
    // The notice names the vendor and says the sound is not kept (EN and HI).
    expect(
      (en as unknown as { ustaad: { voice: { privacyCloud: string } } }).ustaad.voice.privacyCloud,
    ).toMatch(/Sarvam AI.*does not keep/);
    expect(
      (hi as unknown as { ustaad: { voice: { privacyCloud: string } } }).ustaad.voice.privacyCloud,
    ).toMatch(/Sarvam AI/);
  });

  it('analytics: the engine tag is allowed, the text never is; the limit fallback exists', () => {
    expect(
      USTAAD_CLIENT_EVENT_SCHEMAS.ustaad_voice_started.safeParse({
        screen: 'ask',
        mode: 'dictation',
        engine: 'sarvam',
      }).success,
    ).toBe(true);
    expect(
      USTAAD_CLIENT_EVENT_SCHEMAS.ustaad_voice_used.safeParse({
        screen: 'ask',
        mode: 'dictation',
        engine: 'sarvam',
        words: 5,
        text: 'x',
      }).success,
    ).toBe(false);
    expect(
      USTAAD_CLIENT_EVENT_SCHEMAS.ustaad_voice_fallback.safeParse({
        screen: 'ask',
        to: 'keyboard',
        reason: 'limit',
      }).success,
    ).toBe(true);
  });

  it('the recorder and upload load only on the first press (dynamic import), never in a page bundle', () => {
    const btn = src('components/ustaad/media/dictate-button.tsx');
    expect(btn).toMatch(/import\(['"]@\/lib\/ustaad\/dictation-cloud['"]\)/);
    expect(btn).not.toMatch(/^import (?!type )[^\n]*from ['"]@\/lib\/ustaad\/dictation-cloud['"]/m);
    const cloud = src('lib/ustaad/dictation-cloud.ts');
    // One request per clip: no retry loop in the upload.
    expect(cloud).not.toMatch(/retry|for \(let attempt/i);
  });
});
