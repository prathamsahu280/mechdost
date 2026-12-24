/**
 * Every client component's texts reach the browser (UI state audit 2026-11-16: real-sign-in screens showed raw keys such as
 * `workshopTier1.f_low`, because the page's `ClientMessages` list did not name the group). Checked for **each**
 * `<ClientMessages>` on its own since 2026-12-24: the list of the demo's half of a page used to cover for the real one, and a
 * list elsewhere on the page for its neighbour, so the live booking form showed `areaSearch.hint` and the feed's staff menu
 * its keys while this test was green. How a page is read: `helpers/message-providers.ts`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findGaps, providersIn, SRC, type Gap } from './helpers/message-providers';

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const files = walk(SRC).filter((f) => f.endsWith('.tsx'));
const pages = files.filter((f) =>
  /[\\/]\[locale\][\\/](?:.*[\\/])?(?:page|error|loading|not-found)\.tsx$/.test(f),
);

/** The soft-ask's general moment gets its text as props (no client provider on the browse pages: JS budget). */
const propFed = (g: Gap) =>
  g.ns === 'softAsk' &&
  g.via === 'components/notices/push-softask-sheet.tsx' &&
  readFileSync(join(SRC, g.page), 'utf8').includes('<PushSoftAskGeneral');
const line = (g: Gap) => `${g.provider} lacks ${g.ns} (used in ${g.via}, page ${g.page})`;

// The whole website is read once, in about 6 s; on a busy machine more.
describe('each ClientMessages hands over the texts of the components inside it', () => {
  const found = findGaps(pages);

  it('no provider lacks a text group, and no client component with texts stands without a provider', () => {
    expect([...new Set(found.gaps.filter((g) => !propFed(g)).map(line))]).toEqual([]);
  });

  /** A provider nobody walked would be a provider nobody checked. */
  it('reaches every provider of the website, except those of the demo', () => {
    const all = files.flatMap(providersIn);
    expect(all.length).toBeGreaterThan(70);
    const missed = all.filter((at) => !found.providers.has(at)).map((at) => at.replace(/:\d+$/, ''));
    expect(missed.sort()).toEqual([
      // The demo's workshop page and reviews; they go with stages 7 and 9 of docs/plans/demo-mode-removal.md.
      'app/[locale]/workshops/[slug]/page.tsx',
      'components/reviews/reviews-section.tsx',
    ]);
  });

  /** What the walk cannot read is not checked: each case is written down here with the way it is covered instead. */
  it('knows every place that puts the name of a group or of a file together at run time', () => {
    expect([...found.unreadable].sort()).toEqual([
      // Helpers that get the group from their caller: `NAMED_BY_PROP` and `NAMED_BY_ARGUMENT` read it there.
      'components/auth/staff-resign-in-card.tsx: useTranslations(ns)',
      'components/ustaad/common.tsx: useTranslations(`ustaad.${ns}`)',
      'components/ustaad/feed/social-common.tsx: useTranslations(`ustaad.${ns}`)',
    ]);
  });
});

/** Small made-up websites, so the walk is tested on what it has to understand and not on today's pages. */
describe('the walk', () => {
  const PAGE = 'app/[locale]/made-up/page.tsx';
  const client = (body: string, more = '') =>
    `'use client';\nimport { useTranslations } from 'next-intl';\n${more}\nexport function Card() { ${body} }`;
  const CARD = client("const t = useTranslations('garage'); return <p>{t('title')}</p>;");
  const page = (jsx: string, more = '') =>
    `import { ClientMessages } from '@/components/ui/client-messages';
     import { Card } from '@/made-up/card';
     ${more}
     export default function Page({ kind }: { kind: 'a' | 'b' }) { return (${jsx}); }`;
  const site = (sources: Readonly<Record<string, string>>) => {
    const found = findGaps([join(SRC, PAGE)], {
      'app/[locale]/layout.tsx':
        'export default function Layout({ children }) { return <main>{children}</main>; }',
      'made-up/card.tsx': CARD,
      ...sources,
    });
    return {
      gaps: found.gaps.map((g) => `${g.provider.replace(/:\d+$/, '')} lacks ${g.ns}`),
      unreadable: [...found.unreadable],
    };
  };
  const OK = { gaps: [], unreadable: [] };
  const LACKS = { gaps: [`${PAGE} lacks garage`], unreadable: [] };
  const inside = (list: string) => page(`<ClientMessages namespaces={${list}}><Card /></ClientMessages>`);

  it('is content with a group that is handed over, and names one that is not', () => {
    expect(site({ [PAGE]: inside("['garage']") })).toEqual(OK);
    expect(site({ [PAGE]: inside("['cart']") })).toEqual(LACKS);
    expect(site({ [PAGE]: page('<Card />') }).gaps).toEqual(['no provider above it lacks garage']);
  });

  it('checks each provider alone: neither a neighbour nor the demo half of a page covers for it', () => {
    const two = page(`<>
      <ClientMessages namespaces={['garage']}><Card /></ClientMessages>
      <ClientMessages namespaces={['cart']}><Card /></ClientMessages>
    </>`);
    expect(site({ [PAGE]: two })).toEqual(LACKS);
    const halves = page(
      `DATA_MODE === 'api'
        ? <ClientMessages namespaces={['cart']}><Card /></ClientMessages>
        : <ClientMessages namespaces={['garage']}><Card /></ClientMessages>`,
      "import { DATA_MODE } from '@/lib/data-mode';",
    );
    expect(site({ [PAGE]: halves })).toEqual(LACKS);
  });

  it('a provider inside another one replaces its texts', () => {
    const nested = page(`<ClientMessages namespaces={['garage']}>
      <ClientMessages namespaces={['cart']}><Card /></ClientMessages>
    </ClientMessages>`);
    expect(site({ [PAGE]: nested })).toEqual(LACKS);
  });

  it('reads a list however it is written, and reports one it cannot read without stopping', () => {
    for (const list of ["['garage'] satisfies string[]", "['garage'] as const", "[...['garage'], 'cart']"])
      expect(site({ [PAGE]: inside(list) }), list).toEqual(OK);
    expect(site({ [PAGE]: inside("['cart'] satisfies string[]") })).toEqual(LACKS);
    for (const list of ["groupsFor('garage')", "[...(kind === 'a' && ['garage'])]"])
      expect(site({ [PAGE]: inside(list) }).gaps, list).toEqual([`${PAGE} lacks a list this check can read`]);
  });

  it('knows useTranslations under another name', () => {
    const renamed = `'use client';
      import { useTranslations as useWords } from 'next-intl';
      export function Card() { const t = useWords('garage'); return <p>{t('title')}</p>; }`;
    expect(site({ [PAGE]: inside("['garage']"), 'made-up/card.tsx': renamed })).toEqual(OK);
    expect(site({ [PAGE]: inside("['cart']"), 'made-up/card.tsx': renamed })).toEqual(LACKS);
  });

  it('reads the group off the key of a translator without a group', () => {
    for (const use of [
      "t('garage.title')",
      "t.rich('garage.title', {})",
      "t.has('garage.title')",
      "t.raw('garage.title')",
      '<b>{t(`garage.${kind}`)}</b>',
    ]) {
      const card = client(`const t = useTranslations(); const kind = 'a'; return <p>{${use}}</p>;`);
      expect(site({ [PAGE]: inside("['garage']"), 'made-up/card.tsx': card }), use).toEqual(OK);
      const { gaps } = site({ [PAGE]: inside("['cart']"), 'made-up/card.tsx': card });
      expect(gaps, use).toHaveLength(1);
      expect(gaps[0], use).toMatch(/lacks garage/);
    }
  });

  it('says so when a name is only known at run time', () => {
    for (const body of [
      'const t = useTranslations(); return <p>{t(props.name)}</p>;',
      'const t = useTranslations(); return <p>{t.rich(props.name)}</p>;',
      'const t = useTranslations(); return <p>{label(t)}</p>;',
      'const t = useTranslations(props.group); return <p>{t("title")}</p>;',
      'const load = () => import(`./${props.name}`); return <p>{String(load)}</p>;',
    ])
      expect(
        site({ [PAGE]: inside("['garage']"), 'made-up/card.tsx': client(body) }).unreadable,
        body,
      ).toHaveLength(1);
  });

  it('follows a component that is picked from an object, a condition or a lazy import', () => {
    for (const pick of [
      "const Picked = VIEWS['learn'];",
      'const Picked = VIEWS.learn;',
      "const Picked = kind === 'a' ? Card : Other;",
      "const Picked = dynamic(() => import('@/made-up/card').then((m) => m.Card));",
    ]) {
      const source = (list: string) => `import dynamic from 'next/dynamic';
        import { ClientMessages } from '@/components/ui/client-messages';
        import { Card } from '@/made-up/card';
        const Other = () => null;
        const VIEWS = { learn: Card };
        export default function Page({ kind }) {
          ${pick}
          return <ClientMessages namespaces={['${list}']}><Picked /></ClientMessages>;
        }`;
      expect(site({ [PAGE]: source('garage') }), pick).toEqual(OK);
      expect(site({ [PAGE]: source('cart') }), pick).toEqual(LACKS);
    }
  });

  it('a group that a helper names by its argument', () => {
    const card = client(
      "useErrorText('learn'); return null;",
      "import { useErrorText } from '@/made-up/help';",
    );
    const help = "'use client'; export function useErrorText(ns) { return ns; }";
    const sources = { 'made-up/card.tsx': card, 'made-up/help.ts': help };
    expect(site({ [PAGE]: inside("['ustaad.learn']"), ...sources })).toEqual(OK);
    expect(site({ [PAGE]: inside("['ustaad.feed']"), ...sources }).gaps).toEqual([
      `${PAGE} lacks ustaad.learn`,
    ]);
  });

  it('counts the providers of a file from its code, not from a comment that names one', () => {
    const text = `// a <ClientMessages namespaces={[]}> in a comment\n${inside("['garage']")}`;
    findGaps([], { [PAGE]: text });
    expect(providersIn(join(SRC, PAGE))).toHaveLength(1);
  });
});
