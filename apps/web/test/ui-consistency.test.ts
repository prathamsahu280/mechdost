/**
 * UI consistency layer of the state audit (e2e/state-audit/consistency.ts): the pure analysers, with the founder's
 * +91 prefix box (2026-12-01) as the first case.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  colourTokens,
  controlHeights,
  countByRule,
  focusRing,
  fontScale,
  iconScale,
  pairedAlign,
  parseColour,
  parseTokens,
  radiusScale,
  rowAlign,
  sameComponent,
  spacingRhythm,
  loadTokens,
  type ElementFact,
} from '../e2e/state-audit/consistency';

let n = 0;
const fact = (o: Partial<ElementFact> & { x?: number; y?: number; w?: number; h?: number }): ElementFact => ({
  id: n++,
  parent: 1,
  desc: o.desc ?? `el${String(n)}`,
  tag: 'div',
  rect: { x: o.x ?? 0, y: o.y ?? 0, w: o.w ?? 50, h: o.h ?? 48 },
  control: false,
  field: false,
  button: false,
  boxed: false,
  absolute: false,
  inHeading: false,
  decorative: false,
  alignExempt: false,
  consistencyExempt: false,
  userContent: false,
  text: false,
  fontSize: 16,
  lineRatio: 1.5,
  radii: [0, 0, 0, 0],
  color: 'rgb(16, 31, 52)',
  bg: '',
  border: '',
  padding: [0, 0, 0, 0],
  gaps: null,
  icon: 0,
  markers: [],
  ...o,
});

describe('paired-align', () => {
  it('flags the +91 prefix box taller than its input (founder, iPhone)', () => {
    const prefix = fact({ desc: 'span "+91"', boxed: true, x: 0, y: 0, w: 56, h: 52 });
    const input = fact({ desc: 'input tel', control: true, field: true, x: 56, y: 2, w: 200, h: 48 });
    const f = pairedAlign([prefix, input]);
    expect(f).toHaveLength(1);
    expect(f[0]?.severity).toBe('P1');
    expect(f[0]?.detail).toContain('52 vs 48');
  });
  it('passes equal heights and tops (within 1 px)', () => {
    expect(
      pairedAlign([
        fact({ boxed: true, x: 0, y: 10, w: 56, h: 48 }),
        fact({ control: true, x: 56, y: 10.8, w: 200, h: 48.6 }),
      ]),
    ).toEqual([]);
  });
  it('flags a stepper button of another height and a top offset', () => {
    const minus = fact({ control: true, button: true, x: 0, y: 0, w: 44, h: 44 });
    const count = fact({ boxed: true, x: 44, y: 6, w: 40, h: 44 });
    const f = pairedAlign([minus, count]);
    expect(f[0]?.detail).toContain('tops');
    expect(f[0]?.detail).not.toContain('heights');
  });
  it('ignores far apart controls, other rows, other parents, absolute and exempt elements', () => {
    const a = fact({ control: true, x: 0, y: 0, w: 100, h: 48 });
    expect(pairedAlign([a, fact({ control: true, x: 130, y: 0, h: 40 })])).toEqual([]);
    expect(pairedAlign([a, fact({ control: true, x: 100, y: 60, h: 40 })])).toEqual([]);
    expect(pairedAlign([a, fact({ control: true, x: 100, h: 40, parent: 9 })])).toEqual([]);
    expect(pairedAlign([a, fact({ control: true, x: 100, h: 40, absolute: true })])).toEqual([]);
    expect(pairedAlign([a, fact({ control: true, x: 100, h: 40, alignExempt: true })])).toEqual([]);
  });
  it('skips decoration (kbd hint) and multi-line textareas, still compares a one-row textarea', () => {
    const btn = fact({ control: true, button: true, x: 100, y: 0, w: 44, h: 44 });
    expect(pairedAlign([fact({ boxed: true, tag: 'kbd', decorative: true, x: 60, h: 20 }), btn])).toEqual([]);
    expect(pairedAlign([fact({ control: true, tag: 'textarea', x: 0, w: 100, h: 120 }), btn])).toEqual([]);
    expect(pairedAlign([fact({ control: true, tag: 'textarea', x: 0, w: 100, h: 52 }), btn])).toHaveLength(1);
  });
  it('does not pair a plain label with an input', () => {
    expect(pairedAlign([fact({ x: 0, h: 20 }), fact({ control: true, x: 50, h: 48 })])).toEqual([]);
  });
});

describe('control heights', () => {
  it('reports a 46 px field and a 50 px button with the allowed set', () => {
    const f = controlHeights([
      fact({ field: true, control: true, h: 46, desc: 'in' }),
      fact({ button: true, control: true, h: 50, desc: 'bt' }),
      fact({ button: true, control: true, h: 44 }),
      fact({ button: true, control: true, h: 28 }),
    ]);
    expect(f.map((x) => x.where)).toEqual(['in', 'bt']);
    expect(f[0]?.detail).toContain('40/44/48/56');
  });
});

describe('type scale', () => {
  it('flags 13.2 px text and an odd line height, not user content', () => {
    const f = fontScale([
      fact({ text: true, fontSize: 13.2, desc: 'p' }),
      fact({ text: true, fontSize: 13.5 }),
      fact({ text: true, fontSize: 16, lineRatio: 2.4, desc: 'tall' }),
      fact({ text: true, fontSize: 13.2, userContent: true }),
    ]);
    expect(f.map((x) => x.where)).toEqual(['p', 'tall']);
  });
});

describe('radii', () => {
  const tokens = { radii: [8, 9, 15, 16, 18, 24, 25] };
  it('allows token, zero and fully round; flags the rest', () => {
    const f = radiusScale(
      [
        fact({ boxed: true, radii: [16, 16, 16, 16], h: 100, w: 100 }),
        fact({ boxed: true, radii: [0, 0, 0, 0] }),
        fact({ boxed: true, radii: [20, 20, 20, 20], w: 40, h: 40 }),
        fact({ boxed: true, radii: [10, 10, 10, 10], h: 100, w: 100, desc: 'odd' }),
      ],
      tokens,
    );
    expect(f.map((x) => x.where)).toEqual(['odd']);
  });
});

describe('colours', () => {
  const tokens = { light: ['16,31,52', '255,255,255'], dark: ['232,238,245'] };
  it('parses rgb, rgba and srgb', () => {
    expect(parseColour('rgb(1, 2, 3)')).toEqual([1, 2, 3, 1]);
    expect(parseColour('rgba(1, 2, 3, 0.5)')).toEqual([1, 2, 3, 0.5]);
    expect(parseColour('color(srgb 1 0 0 / 0.5)')).toEqual([255, 0, 0, 0.5]);
    expect(parseColour('oklab(0 0 0)')).toBeNull();
  });
  it('flags an off-token text colour, accepts a near one', () => {
    const f = colourTokens(
      [
        fact({ text: true, color: 'rgb(16, 31, 52)' }),
        fact({ text: true, color: 'rgb(18, 33, 50)' }),
        fact({ text: true, color: 'rgb(220, 38, 38)', desc: 'red' }),
        fact({ text: true, color: 'rgb(220, 38, 38)', userContent: true }),
      ],
      tokens,
      'light',
    );
    expect(f.map((x) => x.where)).toEqual(['red']);
  });
});

describe('icons, spacing', () => {
  it('flags a 22 px icon', () => {
    expect(iconScale([fact({ icon: 22, desc: 'ic' }), fact({ icon: 20 })]).map((x) => x.where)).toEqual([
      'ic',
    ]);
  });
  it('flags odd gaps and card padding', () => {
    const f = spacingRhythm([
      fact({ gaps: [10, 8], desc: 'row' }),
      fact({ gaps: [12, 0] }),
      fact({ markers: ['rounded-card'], padding: [18, 20, 20, 20], desc: 'card' }),
      fact({ gaps: [10, 10], consistencyExempt: true }),
    ]);
    expect(f.map((x) => x.where)).toEqual(['row', 'card']);
  });
});

describe('same component', () => {
  it('reports the minority height among press buttons', () => {
    const mk = (h: number, d: string) =>
      fact({ control: true, button: true, markers: ['press'], bg: 'rgb(210, 70, 26)', h, desc: d });
    const f = sameComponent([mk(44, 'a'), mk(44, 'b'), mk(44, 'c'), mk(42, 'odd'), mk(32, 'small')]);
    const h = f.filter((x) => x.detail.includes('height'));
    expect(h.map((x) => x.where)).toEqual(['odd']);
    expect(h[0]?.detail).toContain('use 44 px');
  });
});

describe('focus ring and tokens', () => {
  const css = `@theme { --color-focus: #e65325; --color-focus-field: #101f34; --radius-card: 16px; --radius-button: 9px; --color-ink: #101f34; }
:root[data-theme='dark'] { --color-focus: #ff8b59; --color-focus-field: #e8eef5; --color-ink: #e8eef5; }`;
  it('parses radii and colours from the token css', () => {
    const t = parseTokens(css);
    expect(t.radii).toEqual([9, 16]);
    expect(t.light).toContain('16,31,52');
    expect(t.dark).toContain('232,238,245');
    expect(t.focus).toEqual({ light: '230,83,37', dark: '255,139,89' });
    expect(t.focusField).toEqual({ light: '16,31,52', dark: '232,238,245' });
  });
  it('reads the real tokens file', () => {
    const t = loadTokens();
    expect(t.radii).toContain(16);
    expect(t.focus.light).not.toBe('');
  });
  it('flags a 2px ring', () => {
    const t = parseTokens(css);
    const ok = { desc: 'a', width: 3, style: 'solid', color: 'rgb(230, 83, 37)', offset: 3 };
    expect(focusRing([ok, { ...ok, desc: 'b', width: 2 }], t, 'light').map((x) => x.where)).toEqual(['b']);
    expect(focusRing([ok], t, 'dark')).toHaveLength(1);
  });
  it('a text field shows no outline at all (founder 2026-12-10)', () => {
    const t = parseTokens(css);
    const field = {
      desc: 'input "Search"',
      width: 0,
      style: 'none',
      color: 'rgb(16, 31, 52)',
      offset: 0,
      field: true,
    };
    expect(focusRing([field], t, 'light')).toEqual([]);
    expect(focusRing([{ ...field, width: 2, style: 'solid' }], t, 'light')).toHaveLength(1);
    const orange = { ...field, width: 3, style: 'solid', color: 'rgb(230, 83, 37)', offset: 3 };
    expect(focusRing([orange], t, 'light')).toHaveLength(1);
    expect(focusRing([{ ...orange, field: false }], t, 'light')).toEqual([]);
  });
  it('counts by rule', () => {
    expect(countByRule([{ rule: 'x', severity: 'P2', where: '', detail: '' }])).toEqual({ x: 1 });
  });
});

describe('component fixes found by paired-align (audit 2026-12-01)', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');
  it('the one-row reply field is exactly as high as its 44 px round buttons (24 line + 2 x 9 + 2 border)', () => {
    const s = read('components/ustaad/feed/comments-sheet.tsx');
    expect(s).toMatch(/u-reply-field[^"]*\bpy-\[9px\]/);
    expect(s).not.toMatch(/u-reply-field[^"]*\bpy-2\.5/);
  });
  it('the conversation composer field is 48 px, as high as its round buttons (24 line + 2 x 11 + 2 border)', () => {
    expect(read('components/ustaad/messages/composer.tsx')).toMatch(/min-h-12 w-full[^']*\bpy-\[11px\]/);
  });
  it('the phone number input carries no own top margin beside the +91 box (mt-0 lost to mt-1)', () => {
    const s = read('components/auth/login-flow.tsx');
    expect(s).toContain('${authInputBase} box-border h-12 min-h-0');
    expect(read('components/auth/password-field.tsx')).not.toMatch(/authInputBase =\s*'mt-/);
  });
});

describe('margin overrides that lose to the stylesheet order (audit 2026-12-01)', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : n.endsWith('.tsx') ? [p] : [];
    });
  it('no field class that starts with mt-1 is followed by a plain mt-0 (use portalFieldBare / authInputBase)', () => {
    const bad = walk(join(__dirname, '..', 'src')).filter((f) =>
      /\$\{(?:portalField|authInput)\}\s+mt-0\b/.test(readFileSync(f, 'utf8')),
    );
    expect(bad).toEqual([]);
  });
  it('the delivery-code field and its button sit on one top (portalFieldBare, no margin)', () => {
    for (const f of ['portal/shop-portal.tsx', 'portal/shop-portal-api.tsx'])
      expect(readFileSync(join(__dirname, '..', 'src', 'components', f), 'utf8')).toContain(
        '${portalFieldBare} w-full min-[420px]:w-32',
      );
  });
});

describe('audit leftovers (2026-12-01)', () => {
  const e2e = (p: string) => readFileSync(join(__dirname, '..', 'e2e', 'state-audit', p), 'utf8');
  it('the Hindi best-answer title gets a Hindi long tail, never the English one', () => {
    expect(e2e('api-mode/ustaad-social-fixtures.ts')).toContain("nameHi(c, 'एक्टिवा 6G पिकअप कम है')");
  });
  it('the footer walk waits for the address to change before judging where a link landed', () => {
    expect(e2e('nav-run.ts')).toContain('waitForURL((u) => u.pathname !== before');
  });
});

describe('customer-area source guards (consistency-a)', () => {
  const root = join(__dirname, '..', 'src');
  const read = (p: string) => readFileSync(join(root, p), 'utf8');
  it('the product page and size box use the 44 px Add to cart height of the cards', () => {
    expect(read('app/[locale]/shop/[slug]/page.tsx')).not.toMatch(/className="min-h-12"/);
    expect(read('components/catalogue/size-buy-box.tsx')).not.toMatch(/className="min-h-12"/);
  });
  it('round icon buttons on the shop use the one pill radius at 44 px', () => {
    for (const f of ['wishlist-heart', 'product-info-button']) {
      expect(read(`components/catalogue/${f}.tsx`)).not.toMatch(/size-10[^"]*rounded-full/);
    }
  });
  it('home headings use stepped scale sizes, not fluid clamp()', () => {
    for (const f of readdirSync(join(root, 'components/home'))) {
      expect(read(`components/home/${f}`)).not.toMatch(/text-\[clamp\(/);
    }
  });
  it('inline icons in the customer components cannot be squashed by long text', () => {
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(join(root, dir))) {
        const p = `${dir}/${e}`;
        if (statSync(join(root, p)).isDirectory()) walk(p);
        else if (
          p.endsWith('.tsx') &&
          /aria-hidden="true" className="size-[45]( text-[a-z-]+)?"/.test(read(p))
        )
          bad.push(p);
      }
    };
    for (const d of ['catalogue', 'commerce', 'home', 'account', 'workshops', 'roadside', 'auth']) {
      walk(`components/${d}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('c-row-align (founder 2026-12-10)', () => {
  const card = (desc: string, parts: Record<string, number>) => ({ desc, parts });
  it('flags a body pushed down by a wrapped title (the home audience row)', () => {
    const f = rowAlign([
      {
        parent: 'ul.grid',
        cards: [
          card('a "For customers"', { title: 100, body: 128 }),
          card('a "For mechanics & garages"', { title: 100, body: 150 }),
        ],
      },
    ]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ rule: 'c-row-align', severity: 'P1' });
    expect(f[0]?.detail).toContain('body first line tops differ by 22 px');
  });
  it('flags titles at different tops and each part separately', () => {
    const f = rowAlign([
      {
        parent: 'ul',
        cards: [
          card('a', { title: 100, price: 200, action: 300 }),
          card('b', { title: 110, price: 200, action: 320 }),
        ],
      },
    ]);
    expect(f.map((x) => x.detail.split(',')[1]?.trim().split(' ')[0])).toEqual(['title', 'action']);
  });
  it('accepts tops within 2 px and parts only one card has', () => {
    expect(
      rowAlign([
        {
          parent: 'ul',
          cards: [card('a', { title: 100, body: 130, action: 400 }), card('b', { title: 101.5, body: 131 })],
        },
      ]),
    ).toEqual([]);
  });
  it('ignores a single card and rows already aligned by a subgrid', () => {
    expect(rowAlign([{ parent: 'ul', cards: [card('a', { title: 1, body: 90 })] }])).toEqual([]);
    expect(
      rowAlign([
        { parent: 'ul', cards: [card('a', { title: 100, body: 140 }), card('b', { title: 100, body: 140 })] },
      ]),
    ).toEqual([]);
  });
});
