/**
 * The Raipur mechanic pilot page (`/raipur`, founder 2026-12-14): in both languages, reachable by direct link only,
 * no new colours, no selection ticks, number from the shared source, typed events with no personal data.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import { switchLocalePath } from '../src/lib/locale-path';
import { alternatesFor } from '../src/lib/seo';
import { STATIC_PATHS } from '../src/lib/sitemap-entries';
import { site, whatsappLink } from '../src/lib/site';

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const PAGE = 'src/app/[locale]/raipur/page.tsx';

describe('copy', () => {
  it('has the same keys in English and Hindi', () => {
    expect(Object.keys(hi.raipur).toSorted()).toEqual(Object.keys(en.raipur).toSorted());
  });

  it('keeps the founder text in Hindi', () => {
    expect(hi.raipur.title).toBe('पार्ट्स का ऑर्डर WhatsApp पर। 24 घंटे के अंदर डिलीवरी।');
    expect(hi.raipur.offerBig).toBe('पहले ऑर्डर पर {amount} की छूट');
    expect(hi.raipur.why1).toBe('100% असली पार्ट्स');
    expect(hi.raipur.waText).toBe('Namaste MechDost, mujhe parts order karna hai');
  });

  it('has no Hindi text in the English file except the language name', () => {
    for (const [key, text] of Object.entries(en.raipur)) {
      if (key === 'langHi') continue;
      expect(text, key).not.toMatch(/[ऀ-ॿ]/);
    }
  });

  it('opens WhatsApp with the prefilled text of each language', () => {
    expect(whatsappLink(hi.raipur.waText)).toContain(`wa.me/${site.whatsappNumber}?text=Namaste%20MechDost`);
    expect(whatsappLink(en.raipur.waText)).toContain('Hello%20MechDost');
  });
});

describe('reachability', () => {
  it('is not in the sitemap, header nav, footer or tab bar', () => {
    expect(STATIC_PATHS).not.toContain('/raipur');
    for (const file of [
      'src/lib/nav.ts',
      'src/components/site/footer.tsx',
      'src/components/site/header.tsx',
    ]) {
      expect(src(file), file).not.toMatch(/\/raipur/);
    }
  });

  it('switches to the same page in the other language', () => {
    expect(switchLocalePath('/raipur', 'hi')).toBe('/hi/raipur');
    expect(switchLocalePath('/hi/raipur', 'en')).toBe('/en/raipur');
  });

  it('has a canonical and both hreflang alternates', () => {
    expect(alternatesFor('/raipur', 'hi')).toEqual({
      canonical: '/hi/raipur',
      languages: { en: '/raipur', hi: '/hi/raipur', 'x-default': '/raipur' },
    });
  });
});

describe('page source', () => {
  const page = src(PAGE);
  const parts =
    src('src/components/raipur/raipur-client.tsx') + src('src/components/raipur/raipur-icons.tsx');

  it('takes the numbers from lib/site.ts, never a copy', () => {
    expect(page + parts).not.toMatch(/7978776551|79787 76551/);
    expect(page).toContain('site.supportPhoneE164');
  });

  it('uses site tokens only: no raw colours, no tick icons', () => {
    expect(page + parts).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(page + parts).not.toMatch(/\bChecked?(Icon)?\b|CircleCheck|lucide-react/);
  });

  it("the product cards use the site's own category drawings (founder 2026-12-15), not copies", () => {
    for (const kind of ['battery', 'lubricant', 'bearing'])
      expect(page).toMatch(new RegExp(`<ProductCard\\s+kind="${kind}"`));
    expect(page).toContain('<KindTile kind={kind} size="lg" />');
    expect(page + parts).not.toMatch(/BatteryIcon|OilIcon|BearingIcon/);
  });

  it('keeps the 44 px minimum on every button and link class', () => {
    expect(page).toMatch(/min-h-14/);
    expect(parts).toMatch(/min-h-11/);
  });

  it('links Ustaad Adda in the page language', () => {
    expect(page).toMatch(/localePath\('\/ustaad', locale\)/);
    expect(page).not.toContain('mechdost.com/hi/ustaad');
  });
});

describe('analytics (spec 12)', () => {
  it('accepts the four events with codes only', () => {
    expect(CLIENT_EVENT_SCHEMAS.raipur_pilot_viewed.safeParse({ locale: 'hi' }).success).toBe(true);
    expect(CLIENT_EVENT_SCHEMAS.raipur_whatsapp_clicked.safeParse({ position: 'final' }).success).toBe(true);
    expect(CLIENT_EVENT_SCHEMAS.raipur_call_clicked.safeParse({}).success).toBe(true);
    expect(CLIENT_EVENT_SCHEMAS.raipur_adda_clicked.safeParse({}).success).toBe(true);
  });

  it('rejects extra fields and unknown positions', () => {
    expect(CLIENT_EVENT_SCHEMAS.raipur_call_clicked.safeParse({ phone: '7978776551' }).success).toBe(false);
    expect(CLIENT_EVENT_SCHEMAS.raipur_whatsapp_clicked.safeParse({ position: 'sticky' }).success).toBe(
      false,
    );
  });
});
