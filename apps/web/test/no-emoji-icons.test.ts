import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HOME_ICON_KEYS } from '@mechdost/shared/site-layout';
import { POLICY_ICON_KEYS } from '@mechdost/shared/policy';
import { PLACEHOLDER_KINDS } from '../src/lib/picture-frame';
import { SERVICE_ICONS } from '../src/components/workshops/services/service-icon';
import { SERVICE_TYPE_ICONS, SERVICE_TYPE_TONES } from '@mechdost/shared/service-types-core';
import { CATEGORY_HUES, SERVICE_GLYPHS } from '../src/lib/icon-tones';
import { POLICY_ICON } from '../src/components/ui/policy-icon';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

/**
 * No emoji as icons (founder 2026-12-02: "the website still has emoji at some places"; decisions 2026-12-02 "No emoji
 * as icons"). Every icon on the site is an SVG (lucide or the duotone set in components/ui/icon-tile.tsx). This guard
 * fails when a pictographic emoji, or the emoji presentation selector U+FE0F, appears in web source, shared source or
 * the en / hi locale files, code comments included (reword them: the guard stays simple and strict).
 *
 * Emoji typed by people (Mechanic Network posts and comments, reviews, chats) are user content stored in the database,
 * not source, so they are untouched by this rule.
 */
const ROOT = new URL('../../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const enAdmin: Record<string, string> = en.adminTier2;
const hiAdmin: Record<string, string> = hi.adminTier2;
const ROOTS = ['apps/web/src', 'packages/shared/src'];

/**
 * Paths allowed to hold emoji, each with its reason. Keep this list short.
 * - My Garage: another branch (feat/garage-bay-photos) is rewriting these files; its ⚠ mark is listed in the
 *   2026-12-02 report and must be replaced when that branch lands. Remove the entries then.
 */
const ALLOW_PATHS: readonly RegExp[] = [
  /^apps\/web\/src\/components\/garage\//,
  /^apps\/web\/src\/app\/\[locale\]\/garage\//,
];

/**
 * Characters Unicode marks Extended_Pictographic that are ordinary typography here: © ® ™ and the arrows block
 * (↔ ↗ ↩ in copy and comments). An arrow followed by U+FE0F (emoji style) still fails, because the selector does.
 */
const TYPOGRAPHIC = new Set([0xa9, 0xae, 0x2122]);
const isTypographic = (cp: number) => TYPOGRAPHIC.has(cp) || (cp >= 0x2190 && cp <= 0x21ff);

/**
 * WhatsApp chat message text, not UI icons: the card message (decision 2026-12-09, WhatsApp cards) uses one check mark
 * and one truck on purpose, as a chat message does. Only the `srv_wa_card_` locale keys are exempt (and the
 * picture messages below).
 */
const ALLOW_LINES: readonly RegExp[] = [
  /^\s*"srv_wa_card_[a-z_]+": /,
  // The two picture welcomes' WhatsApp bodies (founder 2026-12-17, approved text submitted to Meta): chat message text with
  // one emoji per line of the list, exactly as approved; not UI icons.
  /^\s*"(?:welcome_photo|mechanic_welcome)": /,
  // The launch offer's WhatsApp message (founder 2026-12-25: "in the message u can add lil icons and emojis"), words he picked and
  // Meta reviews: this message by its first words, not every line called "launch".
  /^\s*"launch": "(?:Battery slow on these cold mornings|ठंडी सुबह में बैटरी)/,
  // The invite to mechanics, the same day: the founder's own words with their emoji, submitted to Meta as they stand.
  /^\s*"mechanic_invite": "🙏 \*नमस्ते उस्ताद, हम MechDost हैं/u,
  // And the two short ones (2026-12-26), his words too.
  /^\s*"mechanic_invite_ask": "🤔 गाड़ी की खराबी/u,
  /^\s*"mechanic_invite_name": "🏅 उस्ताद, आपके हुनर/u,
  /^\s*"mechanic_invite_inside": "👀 उस्ताद अड्डा/u,
  /^\s*"mechanic_form_left": "🙏 उस्ताद, आपका/u,
];

const FILES = /\.(tsx?|css|json|mjs)$/;
const ANY = /[\p{Extended_Pictographic}\uFE0F]/u;

function walk(dir: string, out: string[]) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (FILES.test(name)) out.push(full);
  }
}

function emojiIn(text: string): string[] {
  const found: string[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp === 0xfe0f) found.push('U+FE0F');
    else if (/\p{Extended_Pictographic}/u.test(ch) && !isTypographic(cp)) found.push(ch);
  }
  return found;
}

describe('no emoji as icons (decision 2026-12-02)', () => {
  const files: string[] = [];
  for (const r of ROOTS) walk(join(ROOT, r), files);

  it('finds the source files it guards', () => {
    expect(files.length).toBeGreaterThan(500);
    expect(files.some((f) => f.endsWith('en.json'))).toBe(true);
  });

  it('has no emoji in web source, shared source or the locale files', () => {
    const hits: string[] = [];
    for (const file of files) {
      const rel = relative(ROOT, file).replaceAll('\\', '/');
      if (ALLOW_PATHS.some((re) => re.test(rel))) continue;
      const text = readFileSync(file, 'utf8');
      // Fast path: most files hold no candidate character at all (keeps the walk well under the test timeout).
      if (!ANY.test(text)) continue;
      text.split('\n').forEach((line, i) => {
        if (ALLOW_LINES.some((re) => re.test(line))) return;
        const e = emojiIn(line);
        if (e.length > 0) hits.push(`${rel}:${String(i + 1)} ${e.join(' ')}`);
      });
    }
    expect(hits).toEqual([]);
  }, 30_000);

  it('the detector catches emoji and passes typography', () => {
    for (const bad of ['🔧', '✅', '✋', '⚠️', '⏱️', '🛞', '🪙', '↩️', '⛔', '♥'])
      expect(emojiIn(bad).length, bad).toBeGreaterThan(0);
    for (const ok of ['✓', '★', '☆', '✕', '●', '○', '⌘', '☐', '♡', '©', '™', '→', '↔', '₹', '·', '×'])
      expect(emojiIn(ok), ok).toEqual([]);
  });

  it('the old emoji table and the shared vehicle emoji are gone', () => {
    const exists = (p: string) => {
      try {
        statSync(join(ROOT, p));
        return true;
      } catch {
        return false;
      }
    };
    expect(exists('apps/web/src/lib/emoji.ts')).toBe(false);
    expect(readFileSync(join(ROOT, 'packages/shared/src/vehicles.ts'), 'utf8')).not.toMatch(/VEHICLE_ICON\b/);
  });
});

describe('the icon set stays complete', () => {
  it('the admin picker lists exactly the drawings the web draws', () => {
    expect([...HOME_ICON_KEYS]).toEqual([...PLACEHOLDER_KINDS]);
  });

  it('the sprite has one symbol per drawing, carries the licence note and no script', () => {
    const sprite = readFileSync(join(ROOT, 'apps/web/public/icons/category-icons.svg'), 'utf8');
    for (const k of [...PLACEHOLDER_KINDS, ...SERVICE_GLYPHS, 'all', 'cart'])
      expect(sprite).toContain(`<symbol id="${k}" viewBox="0 0 256 256">`);
    expect(sprite).toMatch(/Phosphor Icons[^>]*MIT License/);
    expect(sprite).not.toMatch(/<script|on\w+=|<image|<foreignObject/i);
    expect(readFileSync(join(ROOT, 'apps/web/public/icons/PHOSPHOR-LICENSE.txt'), 'utf8')).toMatch(
      /MIT License/,
    );
    expect(sprite.length).toBeLessThan(20_000);
  });

  it('every category hue has a token, light and dark share it', () => {
    const tokens = readFileSync(join(ROOT, 'packages/ui/src/tokens.css'), 'utf8');
    for (const h of CATEGORY_HUES) expect(tokens).toMatch(new RegExp(`--color-cat-${h}: #[0-9a-f]{6};`));
  });

  it('every drawing of the sprite has its colour in CSS (data-kind) from a category token', () => {
    const css = readFileSync(join(ROOT, 'apps/web/src/app/[locale]/globals.css'), 'utf8');
    for (const k of [...PLACEHOLDER_KINDS, ...SERVICE_GLYPHS, 'all', 'cart']) {
      const rule = new RegExp(`\\[data-kind='${k}'\\] \\{\\s*--hue: var\\(--color-[a-z-]+\\);`);
      expect(css, k).toMatch(rule);
    }
    for (const h of CATEGORY_HUES) expect(css).toContain(`var(--color-cat-${h})`);
  });

  it('every service icon name draws a sprite symbol and every service tone has a hue; no lucide in services', () => {
    const sprite = readFileSync(join(ROOT, 'apps/web/public/icons/category-icons.svg'), 'utf8');
    const css = readFileSync(join(ROOT, 'apps/web/src/app/[locale]/globals.css'), 'utf8');
    for (const name of SERVICE_TYPE_ICONS) {
      expect(sprite, name).toContain(`<symbol id="${SERVICE_ICONS[name]}" viewBox="0 0 256 256">`);
    }
    for (const t of SERVICE_TYPE_TONES)
      expect(css, t).toMatch(new RegExp(`\\[data-tone='${t}'\\] \\{\\s*--hue: var\\(--color-cat-[a-z]+\\);`));
    expect(
      readFileSync(join(ROOT, 'apps/web/src/components/workshops/services/service-icon.tsx'), 'utf8'),
    ).not.toContain('lucide-react');
  });

  it('every policy icon name has an icon and an admin label in English and Hindi', () => {
    for (const k of POLICY_ICON_KEYS) {
      expect(POLICY_ICON[k]).toBeTruthy();
      expect(enAdmin[`pol_icon_${k}`]).toBeTruthy();
      expect(hiAdmin[`pol_icon_${k}`]).toBeTruthy();
    }
  });

  it('every drawing has an admin label in English and Hindi', () => {
    for (const k of HOME_ICON_KEYS) {
      expect(enAdmin[`lay_icon_${k}`]).toBeTruthy();
      expect(hiAdmin[`lay_icon_${k}`]).toBeTruthy();
    }
  });
});
