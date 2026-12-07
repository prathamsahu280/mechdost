import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Founder video 2026-11-30 (Android Chrome, Mechanic Network replies, sheet and post page): the reply box clipped its
 * two-line placeholder, the photo icon swapped in an "Add a photo" button that had to be tapped again, and the mic
 * revealed a second mic before recording. Source guards for the shared composer (CommentsPanel).
 */
const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');
const sheet = src('components/ustaad/feed/comments-sheet.tsx');
const recorder = src('components/ustaad/media/voice-recorder.tsx');
const css = src('app/[locale]/ustaad/ustaad.css');
const en = JSON.parse(readFileSync(join(__dirname, '../../../packages/shared/src/i18n/en.json'), 'utf8')) as {
  ustaad: { feed: Record<string, string> };
};
const hi = JSON.parse(readFileSync(join(__dirname, '../../../packages/shared/src/i18n/hi.json'), 'utf8')) as {
  ustaad: { feed: Record<string, string> };
};

describe('reply composer: photo opens the picker on the first tap', () => {
  it('the photo button calls the hidden file input click() from its own handler', () => {
    expect(sheet).toMatch(/function openPhotoPicker\(\) \{\s*photoInput\.current\?\.click\(\);\s*\}/);
    expect(sheet).toMatch(/ref=\{photoBtn\}\s*type="button"\s*onClick=\{openPhotoPicker\}/);
    expect(sheet).toMatch(/ref=\{photoInput\}\s*type="file"/);
  });
  it('has no intermediate photo state or second "Add a photo" button', () => {
    expect(sheet).not.toContain("setMode('photo')");
    expect(sheet).not.toContain("'photo'>('text')");
    expect(sheet).not.toContain('<ImagePicker');
  });
  it('shows the chosen photo as a thumbnail with a remove control', () => {
    expect(sheet).toContain("alt={m('photoAlt')}");
    expect(sheet).toContain("{m('photoRemove')}");
    expect(sheet).toContain('data-track="ustaad_photo_remove"');
  });
});

describe('reply composer: the text box', () => {
  it('is one 44 px line minimum that grows to about five lines, then scrolls', () => {
    expect(sheet).toMatch(/const FIELD_MAX_PX = 142;/);
    expect(sheet).toMatch(/el\.style\.height = 'auto';/);
    expect(sheet).toMatch(/Math\.min\(el\.scrollHeight \+ border, FIELD_MAX_PX\)/);
    expect(sheet).toMatch(
      /useLayoutEffect\(\(\) => \{\s*fitField\(field\.current\);\s*\}, \[text, mode\]\);/,
    );
    const field = /className="u-reply-field ([^"]+)"/.exec(sheet)?.[1] ?? '';
    for (const c of ['min-h-11', 'resize-none', 'overflow-y-auto', 'leading-6', 'py-[9px]']) {
      expect(field.split(' ')).toContain(c);
    }
    // No stray fixed height that would clip the text again.
    expect(field).not.toMatch(/(^| )h-\d/);
  });
  it('the placeholder is short enough for one line next to two 44 px buttons (en + hi)', () => {
    expect((en.ustaad.feed.replyPlaceholder ?? 'x'.repeat(99)).length).toBeLessThanOrEqual(16);
    expect((hi.ustaad.feed.replyPlaceholder ?? 'x'.repeat(99)).length).toBeLessThanOrEqual(16);
    expect(hi.ustaad.feed.replyPlaceholder ?? '').not.toMatch(/[A-Za-z]/);
  });
  it('photo is 44 px; the mic/send slot is 56 px with voice first (44 px when off); all align with the box', () => {
    const row = sheet.slice(sheet.indexOf('className="u-composer-row"'));
    expect(
      row.match(/size-11 items-center justify-center rounded-full/g)?.length ?? 0,
    ).toBeGreaterThanOrEqual(1);
    // Founder 2026-12-08 ("make the mic button the biggest one"): admin switch ustaad.media.voice_first.
    expect(sheet).toMatch(/const slotSize = useVoicePrefs\(\)\.first \? 'size-14' : 'size-11';/);
    expect(row.match(/\$\{slotSize\} items-center justify-center rounded-full/g)?.length ?? 0).toBe(2);
    expect(css).toMatch(/\.u-composer-row \{[^}]*align-items: end;/);
  });
  it('the phone sheet lifts above the keyboard (visualViewport)', () => {
    const s = src('components/ustaad/feed/sheet.tsx');
    // Shared with every bottom sheet since the sweep of 2026-12-01 (src/lib/use-keyboard-lift.ts).
    expect(s).toContain("useKeyboardLift(ref, '--u-kb', '--u-vvh')");
    expect(src('lib/use-keyboard-lift.ts')).toContain('window.visualViewport');
    expect(css).toMatch(/\.u-sheet \{\s*margin-bottom: var\(--u-kb, 0px\);/);
  });
});

describe('reply composer: the mic records on the first press', () => {
  it('the composer mounts the recorder with autoStart', () => {
    expect(sheet).toMatch(/<VoiceRecorder\s+autoStart/);
  });
  it('the recorder starts once on mount when autoStart is set, and focuses the Stop button', () => {
    expect(recorder).toMatch(/autoStart = false,/);
    expect(recorder).toMatch(
      /if \(!autoStart \|\| autoStarted\.current\) return;\s*autoStarted\.current = true;\s*mic\.current\?\.focus\(\);\s*void startNow\.current\(\);/,
    );
  });
  it('allowing voice notes on first use goes straight on to recording', () => {
    expect(recorder).toMatch(/if \(autoStart\) void start\(\);/);
  });
  it('the recording state is still announced through the one live region', () => {
    expect(recorder).toMatch(/<p role="status" className="sr-only">\s*\{announcement\}/);
  });
});
