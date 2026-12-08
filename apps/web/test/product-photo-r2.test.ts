/**
 * Product photos on Cloudflare R2 in the website (decision 2026-12-08, runbook photos-to-r2.md): the loader loads a
 * photo straight from the public R2 base only when the build has one AND the API sent the picture's stem; anything
 * else keeps the API route. The CSP allows the R2 host as an image source only, and only an https one.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contentSecurityPolicy } from '../src/lib/csp';

const ID = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const STEM = 'product/0193a1b2-0000-7000-8000-000000000001/0193a1b2-0000-7000-8000-000000000002';

async function loaderWith(env: { api: string; cdn?: string }) {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_API_URL', env.api);
  vi.stubEnv('NEXT_PUBLIC_PRODUCT_PHOTO_BASE', env.cdn ?? '');
  return import('../src/lib/product-photo-loader');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('product photo loader with R2', () => {
  it('without a public base every photo goes through the API route, stem or not', async () => {
    const { productPhotoLoader, productPhotoSrc } = await loaderWith({ api: 'https://api.example.test/' });
    const src = productPhotoSrc({ path: ID, cdn: STEM });
    expect(productPhotoLoader({ src, width: 828 })).toBe(
      `https://api.example.test/v1/product-photos/${ID}/800`,
    );
    expect(productPhotoLoader({ src: ID, width: 300 })).toBe(
      `https://api.example.test/v1/product-photos/${ID}/320`,
    );
  });

  it('with a public base a photo with a stem loads from R2; one without stays on the API', async () => {
    const { productPhotoLoader, productPhotoSrc } = await loaderWith({
      api: 'https://api.example.test',
      cdn: 'https://img.example.test',
    });
    expect(productPhotoLoader({ src: productPhotoSrc({ path: ID, cdn: STEM }), width: 640 })).toBe(
      `https://img.example.test/${STEM}-640.webp`,
    );
    expect(productPhotoLoader({ src: productPhotoSrc({ path: ID, cdn: STEM }), width: 1600 })).toBe(
      `https://img.example.test/${STEM}.webp`,
    );
    expect(productPhotoLoader({ src: productPhotoSrc({ path: ID, cdn: null }), width: 640 })).toBe(
      `https://api.example.test/v1/product-photos/${ID}/640`,
    );
  });
});

describe('CSP with the R2 photo host', () => {
  const imgSrc = (p: string) =>
    p
      .split('; ')
      .find((d) => d.startsWith('img-src '))
      ?.split(' ') ?? [];
  const connectSrc = (p: string) =>
    p
      .split('; ')
      .find((d) => d.startsWith('connect-src '))
      ?.split(' ') ?? [];

  it('adds the https origin to img-src only', () => {
    const p = contentSecurityPolicy({
      dev: false,
      authMode: 'demo',
      productPhotoBase: 'https://img.example.test/x',
    });
    expect(imgSrc(p)).toContain('https://img.example.test');
    expect(connectSrc(p)).not.toContain('https://img.example.test');
  });

  it('ignores an http or malformed base and adds nothing without one', () => {
    for (const productPhotoBase of ['http://img.example.test', 'not a url', undefined]) {
      const p = contentSecurityPolicy({ dev: false, authMode: 'demo', productPhotoBase });
      expect(imgSrc(p).some((o) => o.includes('img.example.test'))).toBe(false);
    }
  });
});
