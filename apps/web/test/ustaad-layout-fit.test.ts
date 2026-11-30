import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// UI state audit 2026-11-29 (API mode, first run of the Mechanic Network pages): rows and controls wider than their
// card or the page. Each guard names the layout rule that keeps the content inside its box.
const src = (path: string) => readFileSync(join(__dirname, '..', 'src', path), 'utf8');

describe('Mechanic Network layouts stay inside their box (audit 2026-11-29)', () => {
  it('the post actions stack until the CARD is wide enough, not the screen (WhatsApp stuck out by 90 px)', () => {
    const card = src('components/ustaad/feed/post-card.tsx');
    expect(card).toContain('@container relative overflow-hidden rounded-[22px]');
    expect(card).not.toContain('min-[420px]:flex-row');
    // Redesign 2026-11-30: on a narrow CARD the strip becomes five equal cells and the share word moves into the name.
    const css = src('app/[locale]/ustaad/ustaad.css');
    expect(css).toMatch(
      /@container \(max-width: 380px\) \{[\s\S]*grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/,
    );
    expect(css).toMatch(/\.u-tool-share > \.u-share-word \{[^}]*clip-path: inset\(50%\)/);
  });

  it('page and list grids use a 0-minimum column, so a long row never widens the page', () => {
    expect(src('components/ustaad/messages/thread-list.tsx')).toContain(
      'grid grid-cols-1 divide-y divide-line-card overflow-hidden',
    );
    expect(src('app/[locale]/ustaad/p/[id]/page.tsx')).toContain('mx-auto grid max-w-2xl grid-cols-1');
    expect(src('components/ustaad/discover/discover-view.tsx')).toContain(
      'mx-auto grid max-w-2xl grid-cols-1',
    );
    expect(src('components/portal/workshop-calendar-api.tsx')).toContain(
      'aria-labelledby="cal-title" className="grid grid-cols-1',
    );
  });

  it('text fields take their column, not their built-in width (join PIN / years, Discover search)', () => {
    expect(src('components/ustaad/join/join-flow.tsx')).toContain('min-h-12 w-full min-w-0 rounded-input');
    expect(src('components/ustaad/discover/discover-view.tsx')).toContain('w-0 min-w-0 flex-1');
  });

  it('the block confirmation replaces the three menu buttons (it was pushed out of the 40 vh menu)', () => {
    const view = src('components/ustaad/messages/thread-view.tsx');
    expect(view).toMatch(/\{confirmBlock \? null : \(/);
    expect(view).toContain('backToBlock.current = true');
  });

  it('report reasons are 24 px radios (WCAG 2.5.8) and photo bubbles size by the screen, not the bubble', () => {
    expect(src('components/ustaad/messages/report-dialog.tsx')).toContain(
      'size-6 shrink-0 accent-accent-button',
    );
    expect(src('components/ustaad/feed/post-menu.tsx')).toContain('size-6 shrink-0 accent-accent-button');
    expect(src('components/ustaad/messages/thread-view.tsx')).toContain('w-64 max-w-[60vw]');
  });

  it('the note under a story video is light on the navy story screen (contrast)', () => {
    expect(src('components/ustaad/feed/story-viewer.tsx')).toContain('tone="dark"');
    expect(src('components/ustaad/media/media-text-note.tsx')).toContain("tone === 'dark' ? 'text-white'");
  });

  it('the video play button takes the uploader title by reference, never into our own label', () => {
    const embed = src('components/ustaad/link-embed/link-embed.tsx');
    expect(embed).toContain('aria-labelledby={video.title ?');
    expect(embed).not.toContain("t('play', { title: video.title })");
  });
});

describe('the comment form fits a 320 px post page (local audit 2026-11-29: 46 px past the section)', () => {
  it('the form grid and the composer row both have a 0-minimum text column (redesign 2026-11-30)', () => {
    const sheet = readFileSync(
      join(__dirname, '..', 'src', 'components/ustaad/feed/comments-sheet.tsx'),
      'utf8',
    );
    // Redesign 2026-11-30: the form grid and the pinned composer row keep a 0-minimum text column.
    expect(sheet).toContain('grid grid-cols-1 gap-2');
    expect(sheet).toContain('className="u-composer-row"');
    const css = readFileSync(join(__dirname, '..', 'src', 'app/[locale]/ustaad/ustaad.css'), 'utf8');
    expect(css).toMatch(/\.u-composer-row \{[^}]*grid-template-columns: minmax\(0, 1fr\) auto auto;/);
  });
});

describe('audit 2026-11-30 (API mode, round 3)', () => {
  it('the calendar day strip nav can shrink below its content, so it scrolls inside instead of widening the page', () => {
    expect(src('components/portal/workshop-calendar-api.tsx')).toContain(
      '<nav aria-label={t(\'cal_days_label\')} className="min-w-0">',
    );
  });

  it('an inbox row keeps the Pehchaan tag whole and lets the name ellipsis (name ran over the tag by 84 px)', () => {
    const list = src('components/ustaad/messages/thread-list.tsx');
    expect(list).toContain('<span className="inline-flex shrink-0">');
    expect(list).toContain('className={`min-w-0 truncate font-heading');
  });

  it('composer text fields hold the member’s own words, outside the Hindi gate', () => {
    const composer = src('components/ustaad/feed/composer.tsx');
    expect(composer.match(/<textarea\s+(?:\/\/[^\n]*\n\s*)?data-user-content/g)?.length).toBe(2);
  });
});

describe('audit 2026-11-30 (API mode, round 4): inbox preview', () => {
  it('the voice length sits outside the ellipsis box, so a figure is never shortened', () => {
    const list = src('components/ustaad/messages/thread-list.tsx');
    expect(list).toContain(
      '<span className="shrink-0 whitespace-nowrap tabular-nums">· {preview.clock}</span>',
    );
    expect(list).not.toContain("${t('previewVoice')} · ${preview.clock}");
  });

  it('the clipped rule judges text inside an ellipsis box by that box, not by an outer clip', () => {
    const geometry = readFileSync(join(__dirname, '..', 'e2e', 'state-audit', 'geometry.ts'), 'utf8');
    expect(geometry).toContain("if (ncs.textOverflow === 'ellipsis' && ncs.overflowX !== 'visible') {");
    // A clipping box that is not an ellipsis box ends the walk: a real cut is still reported.
    expect(geometry).toContain("if (ncs.overflowX !== 'visible' || ncs.overflowY !== 'visible') break;");
  });
});
