import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const CODE = 'abcdefghijklmnopqrstuv';
const PATH = '/hi/partners/apply/mechanic';
const posts: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  posts.length = 0;
  // No browser here: the two things the consent module uses of one.
  const stored = new Map<string, string>();
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), {
      localStorage: {
        getItem: (k: string) => stored.get(k) ?? null,
        setItem: (k: string, v: string) => {
          stored.set(k, v);
        },
        removeItem: (k: string) => {
          stored.delete(k);
        },
      },
    }),
  );
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.test');
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    posts.push({ url, init });
    return Promise.resolve(new Response(null, { status: 204 }));
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const consent = async () => import('@/lib/consent');
const saveConsent = async (analytics: boolean) => {
  (await consent()).saveConsent(analytics);
};
const open = async (search = `?utm_source=whatsapp&w=${CODE}`) => {
  (await import('@/lib/wa-link-open')).reportLinkOpen(search, PATH);
};

describe('the open of a WhatsApp link', () => {
  it('is sent at once for somebody who allowed analytics, with the code and the path only', async () => {
    await saveConsent(true);
    await open();
    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toBe('https://api.example.test/v1/wa-links/open');
    expect(posts[0]!.init.body).toBe(JSON.stringify({ code: CODE, path: PATH }));
    expect(posts[0]!.init.credentials).toBe('omit');
  });

  it('waits for the answer, and goes after Allow', async () => {
    await open();
    expect(posts).toEqual([]);
    await saveConsent(true);
    expect(posts).toHaveLength(1);
  });

  it('is dropped on Essential only, also before a later Allow', async () => {
    await open();
    await saveConsent(false);
    await saveConsent(true);
    expect(posts).toEqual([]);
  });

  it('ignores an address without a well formed code', async () => {
    await saveConsent(true);
    await open('?w=9198765');
    await open('?utm_source=whatsapp');
    expect(posts).toEqual([]);
  });
});
