import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Founder, 2026-12-13, on the admin delivery queue chips: "i hate this with a passion so this should be nowhere in
 * the website" (the check mark on the selected chip; before that, 2026-12-10, on the wishlist heart). A selected,
 * active or current control is shown by token styling only (accent-soft fill, accent border, ink fill for segmented
 * controls) plus aria-pressed / aria-selected / aria-current. A tick may only mean done, verified, matched, copied or
 * "accept" (see the allowlists below, each with its meaning).
 */
const SRC = new URL('../src/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LOCALES = new URL('../../../packages/shared/src/i18n/', import.meta.url).pathname.replace(
  /^\/([A-Za-z]:)/,
  '$1',
);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
const files = walk(SRC).filter((f) => /\.(tsx|ts|css)$/.test(f));
it('scans the source tree', () => {
  expect(files.length).toBeGreaterThan(300);
});
const rel = (f: string) => relative(SRC, f).replaceAll('\\', '/');

/**
 * Files that may contain the literal glyph, and what it means there (never "this option is selected"). Audit 2026-12-18:
 * bullets, the garage checklist, the signed-in row, the approved badge and the location line no longer use it (bullets are
 * a dot, done is a word or a colour with a screen-reader word), so only the Ustaad step and level marks remain.
 */
const GLYPH_OK: Record<string, string> = {
  'app/[locale]/garage/garage.css': 'none expected; kept out of the list on purpose',
  'components/ustaad/card/level-sheet.tsx': 'level reached (done)',
  'components/ustaad/card/verification-progress.tsx': 'verification step done',
};
delete GLYPH_OK['app/[locale]/garage/garage.css'];

/** Files that may render a lucide check, and what it means there. */
const ICON_OK = new Set([
  'app/[locale]/partners/page.tsx', // benefit bullets
  'components/account/refunds-list.tsx', // refund step reached
  'components/catalogue/size-match-chip.tsx', // fits your vehicle
  'components/commerce/coins-earned-card.tsx', // delivered pill
  'components/commerce/status-timeline.tsx', // order step done
  'components/offers/offer-actions.tsx', // code copied
  'components/partner/step-rail.tsx', // onboarding step done
  'components/portal/shop-portal-api.tsx', // Accept order action
  'components/portal/shop-portal.tsx', // Accept order action
  'components/quotes/quote-attachments.tsx', // file attached
  'components/roadside/roadside-tracker.tsx', // tracker step done
  'components/ustaad/correction/suggest-card.tsx', // accept suggestion action
  'components/ustaad/messages/thread-view.tsx', // message sent / read
  'components/ustaad/network/network-view.tsx', // accept request action
  'components/ui/save-tick.tsx', // opt-in "Saved" tick (off by default)
]);

const SELECTED_NEAR =
  /aria-(pressed|selected|current|checked)|has-checked|group-has-checked|\bselected\b|\bisActive\b|(view|filter|status|role|tab|scope|pack|size)\s*===?\s/;

describe('no tick marks the selected state (founder 2026-12-13)', { timeout: 30_000 }, () => {
  it('no locale string carries a tick glyph', () => {
    for (const name of readdirSync(LOCALES).filter((n) => n.endsWith('.json'))) {
      const text = readFileSync(join(LOCALES, name), 'utf8');
      expect(text.match(/[✓✔☑]/g) ?? [], name).toEqual([]);
    }
  });

  it('a literal tick glyph appears only in files whose tick means done, matched or a bullet', () => {
    const bad = files.filter((f) => /[✓✔☑]/.test(readFileSync(f, 'utf8')) && !(rel(f) in GLYPH_OK)).map(rel);
    expect(bad).toEqual([]);
  });

  it('the audited files (2026-12-18) carry no tick glyph at all', () => {
    for (const name of [
      'app/[locale]/shop/[slug]/page.tsx',
      'app/[locale]/workshops/[slug]/page.tsx',
      'components/workshops/workshop-profile-api.tsx',
      'components/home/hero.tsx',
      'components/garage/g-details.tsx',
      'components/garage/g-road.tsx',
      'components/portal/admin-business-api.tsx',
      'components/portal/workshop-portal-api.tsx',
      'components/ustaad/attest/attest-form.tsx',
    ])
      expect(readFileSync(join(SRC, name), 'utf8'), name).not.toMatch(/[✓✔☑]/);
  });

  it('no CSS draws a tick on a pressed, checked, selected or current control', () => {
    for (const f of files.filter((n) => n.endsWith('.css'))) {
      const css = readFileSync(f, 'utf8');
      expect(
        css.match(/\[aria-(checked|pressed|selected|current)[^{]*::(before|after)\s*\{[^}]*✓/g) ?? [],
        rel(f),
      ).toEqual([]);
    }
  });

  it('a lucide Check only renders in the allowlisted files, never beside a selected-state condition', () => {
    const offenders: string[] = [];
    for (const f of files.filter((n) => n.endsWith('.tsx'))) {
      const lines = readFileSync(f, 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (!/<(Check|CheckCheck|TickIcon)\b/.test(line)) return;
        const where = `${rel(f)}:${i + 1}`;
        if (!ICON_OK.has(rel(f))) offenders.push(`${where} not allowlisted`);
        else if (SELECTED_NEAR.test(lines.slice(Math.max(0, i - 2), i + 1).join('\n')))
          offenders.push(`${where} next to a selected-state condition`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('the converted controls still announce their state', () => {
    const must: [string, RegExp][] = [
      ['components/delivery/admin-delivery.tsx', /aria-pressed=\{view === v\}/],
      ['components/notices/notice-centre.tsx', /aria-current=\{f === filter/],
      [
        'components/portal/admin-ia/header-tabs.tsx',
        /aria-current=\{i\.id === active \? 'true' : undefined\}/,
      ],
      ['components/portal/workshop-inspection.tsx', /aria-pressed=\{on\}/],
      ['components/ustaad/jobs/jobs-view.tsx', /aria-current=\{r === role/],
      ['components/catalogue/size-buy-box.tsx', /checked=\{s\.sku === current\.sku\}/],
    ];
    for (const [file, re] of must) expect(readFileSync(join(SRC, file), 'utf8'), file).toMatch(re);
  });
});
