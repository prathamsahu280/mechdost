// node record-site.cjs <folder> "<search words>" "<product name>" <product slug>   (cart only, never an order)
const fs = require('fs'),
  { chromium } = require('module').createRequire(__dirname + '/../../apps/web/package.json')(
    '@playwright/test',
  );
const [, , dir, words, name, slug] = process.argv,
  W =
    (process.env.REELS_DIR || require('os').homedir() + '/Downloads/mechdost/new-reels/source/ads') +
    '/' +
    dir +
    '/site',
  pad = (i) => String(i).padStart(2, '0'),
  ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2);
for (const d of ['type', 'scroll', 'prod']) fs.mkdirSync(W + '/' + d, { recursive: true });
const spots = {};
(async () => {
  const b = await chromium.launch();
  const open = async (u) => {
    const c = await b.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: 'en-IN',
    });
    c.setDefaultTimeout(12000);
    const p = await c.newPage();
    await p.goto('https://mechdost.com' + u, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(2500);
    const e = p.getByRole('button', { name: 'Essential only' });
    for (let k = 0; k < 6 && (await e.isVisible()); k++) {
      await e.click();
      await p.waitForTimeout(500);
    }
    return p;
  };
  const shot = (p, f) => p.screenshot({ path: `${W}/${f}.jpg`, type: 'jpeg', quality: 92 }),
    to = (p, y) => p.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), Math.round(y)),
    top = async (p, l) => (await l.boundingBox()).y + (await p.evaluate(() => scrollY)),
    mid = async (l) => {
      const q = await l.boundingBox();
      return [Math.round(q.x + Math.min(q.width, 180) / 2), Math.round(q.y + q.height / 2)];
    };
  await Promise.all([
    (async () => {
      const p = await open('/shop');
      const q = p.locator('main input[name=q]').first();
      await q.click();
      for (let i = 0; i <= 6; i++) {
        await q.fill(words.slice(0, Math.round((words.length * i) / 6)));
        await shot(p, 'type/' + pad(i));
      }
      spots.search = await mid(
        p.locator('main').getByRole('button', { name: 'Search', exact: true }).first(),
      );
    })(),
    (async () => {
      const p = await open('/shop?q=' + encodeURIComponent(words));
      const card = p.locator(`main a[href="/shop/${slug}"]`).filter({ hasText: name }).first();
      const end = (await top(p, card)) - 470,
        from = Math.max(0, end - 650);
      await to(p, end);
      await p.waitForTimeout(1200);
      for (let i = 0; i <= 30; i++) {
        await to(p, from + (end - from) * ease(i / 30));
        await shot(p, 'scroll/' + pad(i));
      }
      spots.card = await mid(card);
    })(),
    (async () => {
      const p = await open('/shop/' + slug);
      const btn = p.locator('main').getByRole('button', { name: 'Add to cart' }).first();
      const end = Math.max(0, (await top(p, btn)) - 560);
      for (let i = 0; i <= 20; i++) {
        await to(p, end * ease(i / 20));
        await shot(p, 'prod/' + pad(i));
      }
      const q = await btn.boundingBox();
      spots.cart = [195, Math.round(q.y + q.height / 2)];
      await btn.tap();
      await p.waitForTimeout(1000);
      await shot(p, 'prod/added');
    })(),
  ]);
  fs.writeFileSync(W + '/spots.json', JSON.stringify(spots));
  console.log(dir, JSON.stringify(spots));
  await b.close();
})().catch((e) => {
  console.log(dir, e.message.slice(0, 500));
  process.exit(1);
});
