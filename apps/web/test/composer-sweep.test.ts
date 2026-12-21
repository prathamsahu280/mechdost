import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUTO_GROW_MAX_PX, fitToText } from '../src/lib/use-auto-grow';
import { keyboardLift } from '../src/lib/use-keyboard-lift';

/**
 * Sweep 2026-12-01 (founder: the Mechanic Network reply-box bugs, fixed in 82ca0198, found and fixed everywhere):
 * A two-tap attach, B clipped one-line boxes / placeholders, C keyboard over bottom-sheet fields, D small composer
 * buttons. Generic guards over every component, then the instances fixed in this sweep.
 */
const SRC = join(__dirname, '..', 'src');
const src = (p: string) => readFileSync(join(SRC, p), 'utf8');

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return tsxFiles(p);
    return p.endsWith('.tsx') ? [p] : [];
  });
}
const files = tsxFiles(join(SRC, 'components')).map((p) => ({
  name: relative(SRC, p).replace(/\\/g, '/'),
  text: readFileSync(p, 'utf8'),
}));

type Msgs = Record<string, unknown>;
const load = (l: string) =>
  JSON.parse(readFileSync(join(__dirname, `../../../packages/shared/src/i18n/${l}.json`), 'utf8')) as Msgs;
const en = load('en');
const hi = load('hi');
const msg = (m: Msgs, key: string) =>
  key.split('.').reduce<unknown>((o, k) => (o as Msgs | undefined)?.[k], m) as string | undefined;

describe('generic guards (every component)', () => {
  it('B: a one-row textarea always auto-grows (useAutoGrow, or the reply composer fitField)', () => {
    const offenders = files
      .filter((f) => /rows=\{(1|story \? 1)\b/.test(f.text))
      .filter((f) => !/useAutoGrow\(|fitField\(/.test(f.text))
      .map((f) => f.name);
    expect(offenders).toEqual([]);
  });

  it('B: every auto-growing one-row textarea has a 44 px minimum and scrolls past its cap', () => {
    for (const f of files.filter((x) => x.text.includes('useAutoGrow(') && x.text.includes('rows={1}'))) {
      for (const m of f.text.matchAll(/<textarea[\s\S]*?\/>/g)) {
        if (!m[0].includes('rows={1}')) continue;
        // PILL_FIELD (the messages composer's rounded pill) carries the same three classes in its constant.
        if (m[0].includes('className={PILL_FIELD}')) {
          const pill = /const PILL_FIELD =\s*'([^']*)'/.exec(f.text)?.[1] ?? '';
          expect(pill, f.name).toContain('min-h-12');
          expect(pill, f.name).toContain('overflow-y-auto');
          expect(pill, f.name).toContain('resize-none');
          continue;
        }
        // portalField and fieldClass carry min-h-11 / min-h-12 themselves.
        expect(m[0], f.name).toMatch(/min-h-1[12]|\$\{(portalField|portalFieldBare|fieldClass)\}/);
        expect(m[0], f.name).toContain('overflow-y-auto');
        expect(m[0], f.name).toContain('resize-none');
      }
    }
  });

  it('A: no attach icon switches to a photo mode or panel that renders a second picker button', () => {
    const offenders = files
      // A photo panel may open once a file was chosen (onChange), never from the icon's click.
      .filter((f) => /onClick=\{\(\) => \{?\s*(setMode|setPanel|open)\('photo'\)/.test(f.text))
      .map((f) => f.name);
    expect(offenders).toEqual([]);
  });

  it('A: a recorder revealed by a mic/Voice button (voice mode or panel) starts on that tap (autoStart)', () => {
    const offenders: string[] = [];
    for (const f of files) {
      for (const m of f.text.matchAll(/<VoiceRecorder\b[^>]*>/g)) {
        const before = f.text.slice(Math.max(0, m.index - 600), m.index);
        if (/(mode|panel) === 'voice'/.test(before) && !m[0].includes('autoStart')) offenders.push(f.name);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('C: every bottom sheet that can hold a text field lifts above the phone keyboard', () => {
    // Bottom-pinned native dialogs (mt-auto on phones) and the two shared sheet components.
    const allow: Record<string, string> = {
      // The job "Apply" sheet holds a checkbox and the voice recorder only: no text field for a keyboard to cover.
      'components/ustaad/jobs/jobs-view.tsx': 'no text field in the sheet',
      // The price-history panel is text, a chart and buttons: no field for a keyboard to cover.
      'components/catalogue/price-history-panel.tsx': 'no text field in the sheet',
      // The notification soft-ask is text, a preview and two buttons: no field for a keyboard to cover.
      'components/notices/push-softask-sheet.tsx': 'no text field in the sheet',
    };
    const sheets = files.filter((f) => /<dialog[\s\S]{0,400}?className="[^"]*\bmt-auto\b/.test(f.text));
    for (const f of sheets) {
      if (allow[f.name]) continue;
      expect(f.text, f.name).toContain('useKeyboardLift(');
    }
    expect(src('components/ustaad/feed/sheet.tsx')).toContain("useKeyboardLift(ref, '--u-kb', '--u-vvh')");
    expect(src('components/garage/g-sheet.tsx')).toContain("useKeyboardLift(ref, '--g-kb', '--g-vvh')");
    expect(src('app/[locale]/garage/garage.css')).toMatch(
      /dialog\.g-sheet \{\s*margin-bottom: var\(--g-kb, 0px\);/,
    );
    expect(src('app/[locale]/garage/garage.css')).toMatch(/max-height: min\(90dvh, calc\(var\(--g-vvh/);
  });
});

describe('shared helpers', () => {
  it('fitToText grows to the text and stops at the cap', () => {
    const el = { offsetHeight: 46, clientHeight: 44, scrollHeight: 68, style: { height: '' } };
    fitToText(el);
    expect(el.style.height).toBe('70px');
    el.scrollHeight = 400;
    fitToText(el);
    expect(el.style.height).toBe(`${String(AUTO_GROW_MAX_PX)}px`);
    expect(AUTO_GROW_MAX_PX).toBe(142);
    expect(() => {
      fitToText(null);
    }).not.toThrow();
  });

  it('keyboardLift reads the keyboard height from the visual viewport', () => {
    expect(keyboardLift({ innerHeight: 800, visualViewport: { height: 500, offsetTop: 0 } })).toEqual({
      kb: 300,
      vvh: 500,
    });
    expect(keyboardLift({ innerHeight: 800, visualViewport: { height: 800, offsetTop: 0 } })).toEqual({
      kb: 0,
      vvh: 800,
    });
    // Never negative (pinch zoom can scroll the visual viewport down).
    expect(keyboardLift({ innerHeight: 800, visualViewport: { height: 700, offsetTop: 150 } })?.kb).toBe(0);
    expect(keyboardLift({ innerHeight: 800, visualViewport: null })).toBeNull();
  });
});

describe('Mechanic Network messages composer (A + B)', () => {
  const c = src('components/ustaad/messages/composer.tsx');
  it('Photo opens the picker on the first tap: the button calls the hidden input click()', () => {
    expect(c).toMatch(
      /function openPhotoPicker\(\) \{\s*setError\(null\);\s*photoInput\.current\?\.click\(\);\s*\}/,
    );
    expect(c).toMatch(
      /onClick=\{openPhotoPicker\}\s*aria-label=\{t\('photo'\)\}\s*data-track="ustaad_message_photo_open"/,
    );
    expect(c).toMatch(/ref=\{photoInput\}\s*type="file"/);
    expect(c).not.toContain('<ImagePicker');
    expect(c).not.toContain('data-disclosure-trigger="message-photo"');
  });
  it('the photo panel opens only once a photo is chosen, with a thumbnail and Change photo', () => {
    expect(c).toContain("panel === 'photo' && img && imgUrl");
    expect(c).toContain("alt={m('photoAlt')}");
    expect(c).toContain("{m('photoChange')}");
  });
  it('Voice records on the first tap (autoStart)', () => {
    expect(c).toMatch(/<VoiceRecorder\s+autoStart/);
  });
  it('the message box auto-grows', () => {
    expect(c).toContain('useAutoGrow(field, text, panel);');
  });
});

describe('Create post kind tiles (A + B)', () => {
  const c = src('components/ustaad/feed/composer.tsx');
  it('Speak records, Take photo opens the camera and Video the picker from the tile tap itself', () => {
    expect(c).toMatch(/if \(c === 'voice' \|\| c === 'photo' \|\| c === 'video'\) quickStart\(c, true\);/);
    expect(c).toMatch(/setStoryKind\(k\);\s*quickStart\(k, false\);/);
    expect(c).toMatch(/if \(k === 'voice'\) setVoiceAuto\(true\);/);
    expect(c).toMatch(/\(camera \? cameraQuick : galleryQuick\)\.current\?\.click\(\)/);
    expect(c).toMatch(/videoQuick\.current\?\.click\(\)/);
    expect(c).toMatch(/<VoiceRecorder\s+autoStart=\{voiceAuto\}/);
    expect(c).toMatch(/ref=\{cameraQuick\}\s*type="file"\s*accept="image\/\*"\s*capture="environment"/);
  });
  it('the one-line story caption auto-grows', () => {
    expect(c).toContain('useAutoGrow(story ? bodyRef : NO_FIELD, body, story);');
  });
});

describe('quote and admin reply boxes (B) and attachment remove (D)', () => {
  it.each([
    ['components/quotes/quote-thread-api.tsx', 'draftField', 'draft'],
    ['components/quotes/quote-thread.tsx', 'draftField', 'draft'],
    ['components/portal/admin-quotes-api.tsx', 'replyField', 'reply'],
    ['components/portal/admin-console.tsx', 'replyField', 'reply'],
  ])('%s auto-grows its one-row box', (file, ref, value) => {
    const c = src(file);
    expect(c).toContain(`useAutoGrow(${ref}, ${value});`);
    expect(c).toMatch(new RegExp(`ref=\\{${ref}\\}\\s*rows=\\{1\\}`));
  });
  it('the attachment remove control is a 44 px target', () => {
    const c = src('components/quotes/quote-attachments.tsx');
    expect(c).toMatch(/absolute -right-3\.5 -top-3\.5 inline-flex size-11/);
    expect(c).not.toMatch(/absolute -right-2 -top-2 inline-flex size-8/);
  });
});

describe('placeholders short enough for their box (B, en + hi)', () => {
  it.each([
    ['quote.messagePlaceholder', 28],
    ['ustaad.messages.captionPh', 16],
    ['ustaad.local.landmarkPh', 28],
    ['garageAi.askPlaceholder', 32],
  ])('%s fits (<= %i characters)', (key, max) => {
    for (const m of [en, hi]) {
      const v = msg(m, key);
      expect(v, key).toBeDefined();
      expect((v ?? '').length, key).toBeLessThanOrEqual(max);
    }
    expect(msg(hi, key) ?? '').not.toMatch(/[A-Za-z]/);
  });
});
