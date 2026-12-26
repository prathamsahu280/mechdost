/**
 * "No page may feel like a reload" (user rule 2026-11-16, docs/decisions.md): moving inside the site never loads a new
 * document, and a frame shared by several routes lives in a layout so it stays mounted. Source-level guards:
 * 1. every portal with section routes has a `layout.tsx` holding the frame (guard / side bar / message bundles), and
 *    its pages render only the section content;
 * 2. no plain `<a href>` to an internal page, and no `window.location` assignment for an internal move.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const srcDir = resolve(__dirname, '..', 'src');
const appDir = join(srcDir, 'app', '[locale]');
const read = (p: string) => readFileSync(p, 'utf8');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('portal frames live in layouts', () => {
  const portals = [
    { dir: 'admin', frame: 'AdminFrame', source: join(srcDir, 'components', 'portal', 'admin-console.tsx') },
    {
      dir: 'account',
      frame: 'AccountFrame',
      source: join(srcDir, 'components', 'account', 'account-area.tsx'),
    },
    // Workshop portal tabs (partner portals UI upgrade, batch B, 2026-11-27).
    {
      dir: join('partner', 'workshop'),
      frame: 'WorkshopFrame',
      source: join(srcDir, 'components', 'portal', 'workshop', 'workshop-frame.tsx'),
    },
    // Shop portal tabs (partner portals UI upgrade, batch A, 2026-11-28): a route group, so the print slip stays out.
    {
      dir: join('partner', 'shop', '(portal)'),
      frame: 'ShopFrame',
      source: join(srcDir, 'components', 'portal', 'shop', 'shop-frame.tsx'),
    },
  ];

  for (const { dir, frame, source } of portals) {
    it(`${dir}: layout.tsx holds the frame and the message bundles`, () => {
      const layout = join(appDir, dir, 'layout.tsx');
      expect(existsSync(layout)).toBe(true);
      const text = read(layout);
      expect(text).toMatch(new RegExp(`<${frame}[\\s>]`));
      expect(text).toContain('ClientMessages');
      // The page heading lives in the layout too: the concept intro, or (admin, 2026-11-30) one responsive h1 that
      // shares a row with Sign out on phones.
      expect(text).toMatch(/PageIntro|<h1[\s>]/);
    });

    it(`${dir}: section pages render only the section, never the frame`, () => {
      const pages = walk(join(appDir, dir)).filter((f) => /[\\/]page\.tsx$/.test(f));
      expect(pages.length).toBeGreaterThanOrEqual(2);
      for (const page of pages) {
        const text = read(page);
        expect(text, relative(srcDir, page)).not.toMatch(/ClientMessages|PageIntro|PortalGuard|<Container/);
        expect(text, relative(srcDir, page)).not.toMatch(new RegExp(`<${frame}`));
      }
    });

    it(`${dir}: the frame reads the current section from the URL, not from a prop`, () => {
      const text = read(source);
      // The partner kit's frame reads the open tab from the pathname itself (`useCurrentTab`).
      expect(text).toMatch(/useSelectedLayoutSegment|<PartnerFrame/);
    });
  }

  it('the admin and account side bars use PortalNavLink (pending cue on the clicked link)', () => {
    // The admin side tree lives in the admin shell (2026-12-13).
    expect(read(join(srcDir, 'components', 'portal', 'admin-ia', 'shell.tsx'))).toContain('<PortalNavLink');
    expect(read(join(srcDir, 'components', 'account', 'account-area.tsx'))).toContain('<PortalNavLink');
  });
});

/**
 * Plain anchors that are fine: not an internal page (phone, mail, data, external, in-page `#hash`, helper-built
 * external links) or opened in a new tab (a document load there does not replace the page the user is on).
 */
const EXTERNAL_HREF =
  /href=(?:"(?:tel:|mailto:|https?:|#)|\{`(?:tel:|mailto:|https?:|data:|#)|\{(?:whatsappLink|whatsappLinkFor|directionsHref|productPhotoLoader|photoSrc)\()/;

/** Files whose plain anchor is deliberate, with the reason (anything else must be a next/link `Link`). */
const PLAIN_ANCHOR_FILES: Record<string, string> = {
  'components/site/not-found-view.tsx':
    'the "Sign in" on a not-found page: a full load on purpose, it carries the missing address as the referrer',
  'components/auth/account-menu-panel.tsx':
    'the account menu language item: a full load on purpose, like the footer button (bugs 2026-11-13)',
  'components/portal/admin-ia/shell.tsx':
    'the admin language link: a full load on purpose, the locale proxy sets the cookie only on a document request',
  'components/site/language-switcher.tsx':
    'full load on purpose: the locale proxy sets the language cookie only on a document request (bugs 2026-11-13)',
  'components/raipur/raipur-client.tsx':
    'the Raipur page: WhatsApp / phone links and the language switch (a full load on purpose, like the footer switch)',
  'components/catalogue/shop-browser.tsx': 'category chip: onClick prevents default and filters client-side',
  'components/portal/shop-empty.tsx': 'in-page `#id` anchor on the same screen (portal paths use LocalLink)',
  'components/portal/admin-errors-api.tsx': 'Sentry issue link (external)',
  'components/portal/admin-settings-workbench.tsx':
    'the Settings categories and the way back: onClick prevents default and changes the address in place; a new tab still opens the link',
  'components/assistant/assistant-panel.tsx': 'the `external` branch of the assistant action',
};

describe('no full document load for internal moves', () => {
  const files = walk(srcDir).filter((f) => f.endsWith('.tsx'));

  it('has no plain <a> to an internal page (use next/link Link)', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(srcDir, file).split('\\').join('/');
      if (rel in PLAIN_ANCHOR_FILES) continue;
      for (const m of read(file).matchAll(/<a\b[^>]*?>/gs)) {
        const tag = m[0];
        if (EXTERNAL_HREF.test(tag) || tag.includes('target="_blank"')) continue;
        offenders.push(`${rel}: ${tag.replace(/\s+/g, ' ').slice(0, 90)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('the allowlisted files still contain a plain anchor (drop stale entries)', () => {
    for (const rel of Object.keys(PLAIN_ANCHOR_FILES)) {
      expect(read(join(srcDir, rel)), rel).toMatch(/<a\b/);
    }
  });

  it('assigns window.location only in the language switches, sign-out and an account-switching sign-in (fresh load drops the signed-out account, bug 2026-11-23)', () => {
    const offenders: string[] = [];
    for (const file of walk(srcDir).filter((f) => /\.tsx?$/.test(f))) {
      const rel = relative(srcDir, file).split('\\').join('/');
      if (
        rel === 'components/site/language-switcher.tsx' ||
        rel === 'components/raipur/raipur-client.tsx' ||
        rel === 'components/auth/account-menu-panel.tsx' ||
        rel === 'lib/auth/sign-out.ts' ||
        // After a sign-in that switched the account of this page load: a full load, so nothing of the other one is left
        // (`hardLandingTarget` re-checks the target, same site only).
        rel === 'components/auth/login-flow.tsx'
      )
        continue;
      if (/(?:window\.)?location(?:\.href)?\s*=[^=]|location\.(?:assign|replace)\(/.test(read(file)))
        offenders.push(rel);
    }
    expect(offenders).toEqual([]);
    // Walks every source file (several thousand); under a busy machine this took > 5 s (2026-11-22).
  }, 30_000);
});
