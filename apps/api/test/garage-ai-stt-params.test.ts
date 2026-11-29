/**
 * Sarvam speech parameters (research how-to section 3.3, verified against the live API reference 2026-11-29):
 * `language_code=hi-IN`, `mode=codemix` and `keyterms` (a JSON array in one form field, at most 50 terms of at most 64
 * characters, saaras:v4 only). A fake fetch records the form; no vendor is called.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createSarvamStt,
  keytermsFrom,
  SARVAM_KEYTERM_MAX,
  SARVAM_KEYTERM_MAX_CHARS,
} from '../src/garage-ai/stt';

const audio = Buffer.from('x');

function capture() {
  const forms: FormData[] = [];
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    forms.push(init.body as FormData);
    return Promise.resolve(
      new Response(JSON.stringify({ transcript: 'brake pad badalna', language_code: 'hi-IN' })),
    );
  });
  return forms;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Sarvam request', () => {
  it('sends hi-IN, codemix and the keyterms as a JSON array on saaras:v4', async () => {
    const forms = capture();
    await createSarvamStt({ apiKey: 'k'.repeat(12), model: 'saaras:v4' }).transcribe({
      audio,
      mime: 'audio/webm',
      seconds: 5,
      keyterms: ['Exide', 'brake pad'],
    });
    const form = forms[0];
    expect(form?.get('language_code')).toBe('hi-IN');
    expect(form?.get('mode')).toBe('codemix');
    expect(form?.get('model')).toBe('saaras:v4');
    const keyterms = form?.get('keyterms');
    expect(typeof keyterms === 'string' ? (JSON.parse(keyterms) as unknown) : null).toEqual([
      'Exide',
      'brake pad',
    ]);
  });

  it('sends no keyterms on another model, and none when the list is empty', async () => {
    const forms = capture();
    await createSarvamStt({ apiKey: 'k'.repeat(12), model: 'saaras:v3' }).transcribe({
      audio,
      mime: 'audio/webm',
      seconds: 5,
      keyterms: ['Exide'],
    });
    await createSarvamStt({ apiKey: 'k'.repeat(12), model: 'saaras:v4' }).transcribe({
      audio,
      mime: 'audio/webm',
      seconds: 5,
      keyterms: [],
    });
    expect(forms[0]?.get('keyterms')).toBeNull();
    expect(forms[1]?.get('keyterms')).toBeNull();
    expect(forms[0]?.get('mode')).toBe('codemix');
  });

  it('falls back to auto-detect when the Hindi hints are switched off', async () => {
    const forms = capture();
    await createSarvamStt({ apiKey: 'k'.repeat(12), model: 'saaras:v4', hindiHints: false }).transcribe({
      audio,
      mime: 'audio/webm',
      seconds: 5,
      keyterms: ['Exide'],
    });
    expect(forms[0]?.get('language_code')).toBe('unknown');
    expect(forms[0]?.get('mode')).toBeNull();
    expect(forms[0]?.get('keyterms')).toBeNull();
  });
});

describe('keytermsFrom', () => {
  it('keeps at most 50 distinct, trimmed terms of at most 64 characters', () => {
    const names = [
      ' Exide ',
      'exide',
      'x'.repeat(65),
      'a',
      ...Array.from({ length: 80 }, (_, i) => `Part ${String(i)}`),
    ];
    const out = keytermsFrom(names);
    expect(out.length).toBe(SARVAM_KEYTERM_MAX);
    expect(out[0]).toBe('Exide');
    expect(out.every((t) => t.length >= 2 && t.length <= SARVAM_KEYTERM_MAX_CHARS)).toBe(true);
    expect(new Set(out.map((t) => t.toLowerCase())).size).toBe(out.length);
  });

  it('drops control characters and digits-only strings (numbers are masked elsewhere)', () => {
    expect(keytermsFrom(['5W-30\u0000', '123456', 'Bosch'])).toEqual(['5W-30', 'Bosch']);
  });
});
