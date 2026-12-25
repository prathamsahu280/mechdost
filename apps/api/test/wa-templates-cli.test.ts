/**
 * `pnpm wa:templates`: dry run, status and submit against a FAKE Graph API (no network, no real credentials).
 * The token is a made-up string; the tests also prove it never reaches the output.
 */
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { WHATSAPP_TEMPLATES } from '@mechdost/shared/whatsapp';
import { buildMetaTemplates } from '@mechdost/shared/whatsapp-meta';
import { runWaTemplates, type CliDeps } from '../src/notify/wa-templates-cli';

const TOKEN = 'EAAG-fake-management-token-0123456789';
const ENV = {
  WHATSAPP_BUSINESS_ACCOUNT_ID: '112233445566778',
  WHATSAPP_ACCESS_TOKEN: TOKEN,
  WHATSAPP_API_VERSION: 'v23.0',
};
const CATALOGUE = buildMetaTemplates();
/** Without an uploader (`readSample`) image-header templates are not submitted. */
const TEXT_ONLY = CATALOGUE.filter((t) => !('header' in WHATSAPP_TEMPLATES[t.key]));

interface Call {
  method: string;
  url: string;
  body: unknown;
  auth: string | null;
}

interface Reply {
  status: number;
  json: unknown;
}

function harness(replies: Reply[] | ((call: Call) => Reply)) {
  const calls: Call[] = [];
  const lines: string[] = [];
  const saved: unknown[] = [];
  let i = 0;
  const fetchImpl = ((url: string, init: RequestInit = {}) => {
    const call: Call = {
      method: init.method ?? 'GET',
      url,
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null,
      auth: new Headers(init.headers).get('authorization'),
    };
    calls.push(call);
    const r = typeof replies === 'function' ? replies(call) : (replies[i++] ?? { status: 500, json: {} });
    return Promise.resolve(new Response(JSON.stringify(r.json), { status: r.status }));
  }) as typeof fetch;
  const deps: CliDeps = {
    fetchImpl,
    out: (l) => lines.push(l),
    sleep: () => Promise.resolve(),
    saveStatuses: (s) => {
      saved.push(s);
      return Promise.resolve();
    },
  };
  return { calls, lines, saved, deps, text: () => lines.join('\n') };
}

const existing = (rows: { name: string; language: string; status: string }[]): Reply => ({
  status: 200,
  json: { data: rows.map((r, n) => ({ ...r, category: 'UTILITY', id: String(n) })) },
});

describe('dry run (default)', () => {
  it('prints every template in en and hi, calls nothing and needs no credentials', async () => {
    const h = harness([]);
    const code = await runWaTemplates([], {}, h.deps);
    expect(code).toBe(0);
    expect(h.calls).toHaveLength(0);
    expect(h.text()).toContain('order_confirmed');
    expect(h.text()).toContain('hi');
    expect(h.text()).toContain(`${String(CATALOGUE.length)} template`);
    expect(h.text()).toMatch(/dry run/i);
  });
});

describe('--status', () => {
  it('lists Meta statuses, marks missing catalogue templates and never prints the token', async () => {
    const h = harness([
      existing([
        { name: 'order_confirmed', language: 'en', status: 'APPROVED' },
        { name: 'mechdost_otp', language: 'en', status: 'APPROVED' },
      ]),
    ]);
    const code = await runWaTemplates(['--status'], ENV, h.deps);
    expect(code).toBe(0);
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0]?.method).toBe('GET');
    expect(h.calls[0]?.url).toContain('/v23.0/112233445566778/message_templates');
    expect(h.calls[0]?.auth).toBe(`Bearer ${TOKEN}`);
    expect(h.text()).toMatch(/order_confirmed\s+en\s+approved/i);
    expect(h.text()).toMatch(/order_confirmed\s+hi\s+missing/i);
    expect(h.text()).not.toContain(TOKEN);
  });

  it('--save stores only the templates the catalogue owns', async () => {
    const h = harness([
      existing([
        { name: 'order_confirmed', language: 'en', status: 'APPROVED' },
        { name: 'mechdost_otp', language: 'en', status: 'APPROVED' },
      ]),
    ]);
    expect(await runWaTemplates(['--status', '--save'], ENV, h.deps)).toBe(0);
    expect(h.saved).toEqual([{ 'order.confirmed': { en: 'approved' } }]);
  });

  it('reads further pages by cursor and never follows the token-bearing next URL', async () => {
    const h = harness((call) =>
      call.url.includes('after=CUR1')
        ? existing([{ name: 'order_confirmed', language: 'hi', status: 'PENDING' }])
        : {
            status: 200,
            json: {
              data: [{ name: 'order_confirmed', language: 'en', status: 'APPROVED' }],
              paging: {
                cursors: { after: 'CUR1' },
                next: 'https://graph.facebook.com/leak?access_token=LEAK',
              },
            },
          },
    );
    expect(await runWaTemplates(['--status', '--save'], ENV, h.deps)).toBe(0);
    expect(h.calls).toHaveLength(2);
    expect(h.calls.every((c) => !c.url.includes('LEAK'))).toBe(true);
    expect(h.saved).toEqual([{ 'order.confirmed': { en: 'approved', hi: 'pending' } }]);
  });

  it('says what is missing when credentials are not set', async () => {
    const h = harness([]);
    expect(await runWaTemplates(['--status'], {}, h.deps)).toBe(2);
    expect(h.text()).toContain('WHATSAPP_BUSINESS_ACCOUNT_ID');
    expect(h.calls).toHaveLength(0);
  });

  it('prefers WHATSAPP_MANAGEMENT_TOKEN over the sending token when set', async () => {
    const h = harness([existing([])]);
    await runWaTemplates(
      ['--status'],
      { ...ENV, WHATSAPP_MANAGEMENT_TOKEN: 'EAAG-management-9999999999' },
      h.deps,
    );
    expect(h.calls[0]?.auth).toBe('Bearer EAAG-management-9999999999');
  });
});

describe('--submit', () => {
  it('refuses without --yes and calls nothing', async () => {
    const h = harness([]);
    expect(await runWaTemplates(['--submit'], ENV, h.deps)).toBe(2);
    expect(h.calls).toHaveLength(0);
    expect(h.text()).toContain('--yes');
  });

  it('refuses to mix modes', async () => {
    const h = harness([]);
    expect(await runWaTemplates(['--submit', '--dry-run', '--yes'], ENV, h.deps)).toBe(2);
    expect(h.calls).toHaveLength(0);
  });

  it('creates only the missing templates, with Meta payloads, and never edits or deletes', async () => {
    const all = Object.values(WHATSAPP_TEMPLATES).map((t) => t.name);
    const have = [{ name: 'order_confirmed', language: 'en', status: 'APPROVED' }];
    const h = harness((call) =>
      call.method === 'GET'
        ? existing(have)
        : { status: 200, json: { id: 'new-id', status: 'PENDING', category: 'UTILITY' } },
    );
    const code = await runWaTemplates(['--submit', '--yes'], ENV, h.deps);
    expect(code).toBe(0);
    const posts = h.calls.filter((c) => c.method === 'POST');
    expect(posts).toHaveLength(TEXT_ONLY.length - 1);
    expect(h.text()).toContain('skipped account_welcome_photo/en: image header');
    expect(h.calls.every((c) => c.method === 'GET' || c.method === 'POST')).toBe(true);
    expect(posts.every((c) => c.url.endsWith('/112233445566778/message_templates'))).toBe(true);
    expect(
      posts.some(
        (c) =>
          (c.body as { name: string; language: string }).name === 'order_confirmed' &&
          (c.body as { language: string }).language === 'en',
      ),
    ).toBe(false);
    const first = posts[0]?.body as {
      name: string;
      language: string;
      category: string;
      components: { type: string }[];
    };
    expect(all).toContain(first.name);
    expect(first.category).toBe('UTILITY');
    expect(first.components[0]?.type).toBe('BODY');
    expect(h.text()).not.toContain(TOKEN);
  });

  it('does nothing when every template already exists', async () => {
    const rows = Object.values(WHATSAPP_TEMPLATES).flatMap((t) =>
      (['en', 'hi'] as const).map((language) => ({ name: t.name, language, status: 'APPROVED' })),
    );
    const h = harness([existing(rows)]);
    expect(await runWaTemplates(['--submit', '--yes'], ENV, h.deps)).toBe(0);
    expect(h.calls).toHaveLength(1);
    expect(h.text()).toMatch(/nothing to submit/i);
  });

  it('retries a rate limit with backoff, then succeeds', async () => {
    let posts = 0;
    const only = Object.values(WHATSAPP_TEMPLATES).flatMap((t) =>
      (['en', 'hi'] as const).map((language) => ({ name: t.name, language, status: 'APPROVED' })),
    );
    const rows = only.filter((r) => !(r.name === 'order_confirmed' && r.language === 'hi'));
    const sleeps: number[] = [];
    const h = harness((call) => {
      if (call.method === 'GET') return existing(rows);
      posts += 1;
      return posts === 1
        ? { status: 429, json: { error: { code: 80008, message: 'rate limit' } } }
        : { status: 200, json: { id: '9', status: 'PENDING', category: 'UTILITY' } };
    });
    h.deps.sleep = (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    };
    expect(await runWaTemplates(['--submit', '--yes'], ENV, h.deps)).toBe(0);
    expect(posts).toBe(2);
    expect(sleeps).toHaveLength(1);
  });

  it('reports a Meta refusal without the token, continues, and exits non-zero', async () => {
    const rows = Object.values(WHATSAPP_TEMPLATES).flatMap((t) =>
      (['en', 'hi'] as const).map((language) => ({ name: t.name, language, status: 'APPROVED' })),
    );
    const missing = rows.filter((r) => !(r.name === 'order_confirmed'));
    const h = harness((call) =>
      call.method === 'GET'
        ? existing(missing)
        : {
            status: 400,
            json: { error: { code: 100, error_subcode: 2388001, message: `bad token ${TOKEN}` } },
          },
    );
    expect(await runWaTemplates(['--submit', '--yes'], ENV, h.deps)).toBe(1);
    expect(h.calls.filter((c) => c.method === 'POST')).toHaveLength(2);
    expect(h.text()).toContain('100');
    expect(h.text()).not.toContain(TOKEN);
  });

  it('treats "already exists" as done', async () => {
    const rows = Object.values(WHATSAPP_TEMPLATES).flatMap((t) =>
      (['en', 'hi'] as const).map((language) => ({ name: t.name, language, status: 'APPROVED' })),
    );
    const h = harness((call) =>
      call.method === 'GET'
        ? existing(rows.filter((r) => r.name !== 'order_confirmed'))
        : { status: 400, json: { error: { code: 100, error_subcode: 2388024, message: 'exists' } } },
    );
    expect(await runWaTemplates(['--submit', '--yes'], ENV, h.deps)).toBe(0);
    expect(h.text()).toMatch(/already exists/i);
  });
});

describe('--edit (founder 2026-12-08: resubmit changed Hindi wording under the same names)', () => {
  const rows = [
    { name: 'ustaad_verified', language: 'hi', status: 'APPROVED' },
    { name: 'ustaad_verified', language: 'en', status: 'APPROVED' },
  ];

  it('refuses without --yes and calls nothing', async () => {
    const h = harness([]);
    expect(await runWaTemplates(['--edit', 'ustaad_verified/hi'], ENV, h.deps)).toBe(2);
    expect(h.calls).toHaveLength(0);
  });

  it('edits only the named template through its Meta id, sending the catalogue body and keeping the category', async () => {
    const h = harness((call) =>
      call.method === 'GET' ? existing(rows) : { status: 200, json: { success: true } },
    );
    expect(await runWaTemplates(['--edit', 'ustaad_verified/hi', '--yes'], ENV, h.deps)).toBe(0);
    const posts = h.calls.filter((c) => c.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.url).toBe('https://graph.facebook.com/v23.0/0');
    const body = posts[0]?.body as { components: { type: string; text?: string }[]; category?: string };
    expect(body.category).toBeUndefined();
    expect(body.components.find((c) => c.type === 'BODY')?.text).toContain('उस्ताद अड्डा');
    expect(h.calls.find((c) => c.method === 'GET')?.url).toContain('fields=name,language,status,category,id');
    expect(h.text()).toContain('edited ustaad_verified/hi');
    expect(h.text()).not.toContain(TOKEN);
  });

  it('refuses names outside the catalogue or missing on Meta, and edits nothing', async () => {
    const h = harness((call) => (call.method === 'GET' ? existing(rows) : { status: 200, json: {} }));
    expect(
      await runWaTemplates(['--edit', 'not_a_template/hi,ustaad_verified/hi', '--yes'], ENV, h.deps),
    ).toBe(1);
    expect(h.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    expect(h.text()).toContain('not in the catalogue: not_a_template/hi');
    const h2 = harness((call) => (call.method === 'GET' ? existing([]) : { status: 200, json: {} }));
    expect(await runWaTemplates(['--edit', 'ustaad_verified/hi', '--yes'], ENV, h2.deps)).toBe(1);
    expect(h2.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    expect(h2.text()).toContain('not on Meta: ustaad_verified/hi');
  });

  it('reports a Meta refusal without the token and exits non-zero', async () => {
    const h = harness((call) =>
      call.method === 'GET'
        ? existing(rows)
        : {
            status: 400,
            json: { error: { code: 100, error_subcode: 2388023, message: `edit limit ${TOKEN}` } },
          },
    );
    expect(await runWaTemplates(['--edit', 'ustaad_verified/hi', '--yes'], ENV, h.deps)).toBe(1);
    expect(h.text()).toContain('FAILED ustaad_verified/hi');
    expect(h.text()).not.toContain(TOKEN);
  });
});

describe('--edit on a rejected template (Meta INCORRECT_CATEGORY, 2026-12-08)', () => {
  it('sends the catalogue category too, because Meta allows a category change only on a rejected template', async () => {
    const h = harness((call) =>
      call.method === 'GET'
        ? {
            status: 200,
            json: {
              data: [
                {
                  name: 'ustaad_verified',
                  language: 'hi',
                  status: 'REJECTED',
                  category: 'MARKETING',
                  id: '7',
                },
              ],
            },
          }
        : { status: 200, json: { success: true } },
    );
    expect(await runWaTemplates(['--edit', 'ustaad_verified/hi', '--yes'], ENV, h.deps)).toBe(0);
    const body = h.calls.find((c) => c.method === 'POST')?.body as { category?: string };
    expect(body.category).toBe('UTILITY');
  });
});

describe('--submit with an image header (founder 2026-12-22: held post with its photo)', () => {
  const others = Object.values(WHATSAPP_TEMPLATES)
    .filter((t) => t.name !== 'staff_ustaad_held_post_photo')
    .flatMap((t) =>
      (['en', 'hi'] as const).map((language) => ({ name: t.name, language, status: 'APPROVED' })),
    );
  const setup = (upload: Reply) => {
    const read: string[] = [];
    const h = harness((call) => {
      if (call.url.includes('/app?')) return { status: 200, json: { id: '4455' } };
      if (call.url.includes('/uploads?')) return { status: 200, json: { id: 'upload:abc' } };
      if (call.url.endsWith('/upload:abc')) return upload;
      if (call.method === 'GET') return existing(others);
      return { status: 200, json: { id: '1', status: 'PENDING', category: 'UTILITY' } };
    });
    h.deps.readSample = (p) => {
      read.push(p);
      return Promise.resolve(new Uint8Array([1, 2, 3]));
    };
    return { ...h, read };
  };

  it('uploads one brand picture from the repo and submits both languages with its handle', async () => {
    const h = setup({ status: 200, json: { h: '4::handle' } });
    expect(
      await runWaTemplates(['--submit', '--yes', '--include', 'staff_ustaad_held_post_photo'], ENV, h.deps),
    ).toBe(0);
    expect(h.read).toEqual(['apps/web/public/brand/icons/og-image.png']);
    expect(h.calls.find((c) => c.url.endsWith('/upload:abc'))?.auth).toBe(`OAuth ${TOKEN}`);
    const created = h.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/message_templates'));
    expect(created).toHaveLength(2);
    for (const c of created)
      expect((c.body as { components: unknown[] }).components[0]).toEqual({
        type: 'HEADER',
        format: 'IMAGE',
        example: { header_handle: ['4::handle'] },
      });
    expect(h.text()).not.toContain(TOKEN);
  });

  it('launch_offer goes alone, each language with its own picture, and every named picture is in the repo', async () => {
    const read: string[] = [];
    // The account has none of ours yet: only the named one is created.
    const own = harness((call) => {
      if (call.url.includes('/app?')) return { status: 200, json: { id: '4455' } };
      if (call.url.includes('/uploads?')) return { status: 200, json: { id: 'upload:abc' } };
      if (call.url.endsWith('/upload:abc')) return { status: 200, json: { h: '4::handle' } };
      if (call.method === 'GET') return existing([]);
      return { status: 200, json: { id: '1', status: 'PENDING', category: 'MARKETING' } };
    });
    own.deps.readSample = (path) => {
      read.push(path);
      return readFile(new URL(`../../../${path}`, import.meta.url));
    };
    expect(await runWaTemplates(['--submit', '--yes', '--only', 'launch_offer'], ENV, own.deps)).toBe(0);
    expect(read).toEqual([
      'apps/web/public/wa/offers/launch-en.png',
      'apps/web/public/wa/offers/launch-hi.png',
    ]);
    const created = own.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/message_templates'));
    expect(created.map((c) => c.body)).toMatchObject([
      { name: 'launch_offer', language: 'en', category: 'MARKETING' },
      { name: 'launch_offer', language: 'hi', category: 'MARKETING' },
    ]);
  });

  it('launch_offer_parts goes alone and in Hindi only, with its own picture', async () => {
    const read: string[] = [];
    const h = harness((call) => {
      if (call.url.includes('/app?')) return { status: 200, json: { id: '4455' } };
      if (call.url.includes('/uploads?')) return { status: 200, json: { id: 'upload:abc' } };
      if (call.url.endsWith('/upload:abc')) return { status: 200, json: { h: '4::handle' } };
      if (call.method === 'GET') return existing([]);
      return { status: 200, json: { id: '1', status: 'PENDING', category: 'MARKETING' } };
    });
    h.deps.readSample = (path) => {
      read.push(path);
      return readFile(new URL(`../../../${path}`, import.meta.url));
    };
    expect(await runWaTemplates(['--submit', '--yes', '--only', 'launch_offer_parts'], ENV, h.deps)).toBe(0);
    expect(read).toEqual(['apps/web/public/wa/offers/launch-parts-hi.png']);
    const created = h.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/message_templates'));
    expect(created.map((c) => c.body)).toMatchObject([{ name: 'launch_offer_parts', language: 'hi' }]);
    const dry = harness([]);
    expect(await runWaTemplates(['--dry-run', '--only', 'launch_offer_parts'], {}, dry.deps)).toBe(0);
    expect(dry.text()).toContain('1 template(s) (1 names x hi); 0 problem(s).');
  });

  it('leaves the photo version out unless it is named: no picture goes up, nothing is created', async () => {
    const h = setup({ status: 200, json: { h: '4::handle' } });
    expect(await runWaTemplates(['--submit', '--yes'], ENV, h.deps)).toBe(0);
    expect(h.read).toEqual([]);
    expect(h.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    expect(h.text()).toContain('kept asleep on purpose');
  });

  it('submits nothing when Meta does not take the picture', async () => {
    const h = setup({ status: 400, json: { error: { code: 100 } } });
    expect(
      await runWaTemplates(['--submit', '--yes', '--include', 'staff_ustaad_held_post_photo'], ENV, h.deps),
    ).toBe(1);
    expect(h.calls.filter((c) => c.url.endsWith('/message_templates') && c.method === 'POST')).toHaveLength(
      0,
    );
  });
});

describe.each(['order_out_for_delivery', 'workshop_add_location'])(
  '--only %s: named templates and nothing else (founder approves one template at a time)',
  (NAME) => {
    const created: Reply = { status: 200, json: { id: 'new-id', status: 'PENDING', category: 'UTILITY' } };
    const nothingOnMeta = (call: Call) => (call.method === 'GET' ? existing([]) : created);
    const posted = (calls: readonly Call[]) =>
      calls
        .filter((c) => c.method === 'POST')
        .map((c) => {
          const b = c.body as { name: string; language: string };
          return `${b.name}/${b.language}`;
        });

    it('submits both languages of the named template, although Meta misses the whole catalogue', async () => {
      const h = harness(nothingOnMeta);
      expect(await runWaTemplates(['--submit', '--yes', '--only', NAME], ENV, h.deps)).toBe(0);
      expect(posted(h.calls)).toEqual([`${NAME}/en`, `${NAME}/hi`]);
      expect(h.text()).not.toContain('order_confirmed');
    });

    it('says what it will create before it creates anything', async () => {
      const h = harness(nothingOnMeta);
      let saidFirst = '';
      const fetchImpl = ((url: string, init?: RequestInit) => {
        if (init?.method === 'POST' && saidFirst === '') saidFirst = h.text();
        return h.deps.fetchImpl(url, init);
      }) as typeof fetch;
      await runWaTemplates(['--submit', '--yes', '--only', NAME], ENV, { ...h.deps, fetchImpl });
      expect(saidFirst).toContain(`Creating on Meta: ${NAME}/en, ${NAME}/hi`);
    });

    it('takes several names, with spaces after the commas', async () => {
      const h = harness(nothingOnMeta);
      const argv = ['--submit', '--yes', '--only', `${NAME}, order_confirmed`];
      expect(await runWaTemplates(argv, ENV, h.deps)).toBe(0);
      expect(posted(h.calls).sort()).toEqual(
        [`${NAME}/en`, `${NAME}/hi`, 'order_confirmed/en', 'order_confirmed/hi'].sort(),
      );
    });

    it('creates nothing when Meta already has it, and still needs --yes', async () => {
      const have = harness([
        existing(['en', 'hi'].map((language) => ({ name: NAME, language, status: 'PENDING' }))),
      ]);
      expect(await runWaTemplates(['--submit', '--yes', '--only', NAME], ENV, have.deps)).toBe(0);
      expect(have.calls).toHaveLength(1);
      const unsure = harness([]);
      expect(await runWaTemplates(['--submit', '--only', NAME], ENV, unsure.deps)).toBe(2);
      expect(unsure.calls).toHaveLength(0);
    });

    it.each(['workshop_add_locaton', `${NAME},nope`, '', `${NAME},`])(
      'refuses "%s" with exit code 1 and calls nothing',
      async (names) => {
        for (const mode of [['--submit', '--yes'], ['--status'], ['--dry-run']]) {
          const h = harness([]);
          expect(await runWaTemplates([...mode, `--only=${names}`], ENV, h.deps)).toBe(1);
          expect(h.calls).toHaveLength(0);
          expect(h.text()).toContain('not in the catalogue');
        }
      },
    );

    it('limits the dry run and --status to the named templates', async () => {
      const dry = harness([]);
      expect(await runWaTemplates(['--only', NAME], {}, dry.deps)).toBe(0);
      expect(dry.text()).toContain('2 template(s) (1 names x en, hi); 0 problem(s).');
      const h = harness([
        existing([
          { name: 'order_confirmed', language: 'en', status: 'APPROVED' },
          { name: NAME, language: 'en', status: 'PENDING' },
        ]),
      ]);
      expect(await runWaTemplates(['--status', '--only', NAME], ENV, h.deps)).toBe(0);
      expect(h.text()).not.toContain('order_confirmed');
      expect(h.text()).toMatch(new RegExp(`${NAME} +en +pending`));
      expect(h.text()).toMatch(new RegExp(`${NAME} +hi +missing`));
    });

    it('does not mix with --save (a part would overwrite the stored statuses) or with --edit', async () => {
      for (const argv of [
        ['--status', '--save', '--only', NAME],
        ['--edit', `${NAME}/en`, '--yes', '--only', NAME],
      ]) {
        const h = harness([]);
        expect(await runWaTemplates(argv, ENV, h.deps)).toBe(2);
        expect(h.calls).toHaveLength(0);
      }
    });

    it('naming a template that sleeps on purpose does not wake it: that takes --include', async () => {
      const h = harness(nothingOnMeta);
      const argv = ['--submit', '--yes', '--only', 'staff_ustaad_held_post_photo'];
      expect(await runWaTemplates(argv, ENV, h.deps)).toBe(0);
      expect(posted(h.calls)).toEqual([]);
      expect(h.text()).toContain('kept asleep on purpose');
    });
  },
);

describe('a template in one language (founder 2026-12-25: the invite to mechanics, "hindi only")', () => {
  const NAME = 'mechanic_network_invite';

  it('passes the dry run by itself, with its picture named', async () => {
    const h = harness([]);
    expect(await runWaTemplates(['--dry-run', '--only', NAME], {}, h.deps)).toBe(0);
    expect(h.text()).toContain('1 template(s)');
    expect(h.text()).toContain('0 problem(s)');
    expect(h.text()).toContain('sample: apps/web/public/wa/outreach/mechanic-invite-hi.png');
  });

  it('goes to Meta once, in Hindi, with its own picture as the example; nobody waits for an English one', async () => {
    const read: string[] = [];
    const h = harness((call) => {
      if (call.url.includes('/app?')) return { status: 200, json: { id: '4455' } };
      if (call.url.includes('/uploads?')) return { status: 200, json: { id: 'upload:abc' } };
      if (call.url.endsWith('/upload:abc')) return { status: 200, json: { h: '4::handle' } };
      if (call.method === 'GET') return existing([]);
      return { status: 200, json: { id: '1', status: 'PENDING', category: 'MARKETING' } };
    });
    h.deps.readSample = (p) => {
      read.push(p);
      return Promise.resolve(new Uint8Array([1, 2, 3]));
    };
    expect(await runWaTemplates(['--submit', '--yes', '--only', NAME], ENV, h.deps)).toBe(0);
    expect(read).toEqual(['apps/web/public/wa/outreach/mechanic-invite-hi.png']);
    const created = h.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/message_templates'));
    expect(created).toHaveLength(1);
    const body = created[0]?.body as { components: unknown[] };
    expect(body).toMatchObject({ name: NAME, language: 'hi', category: 'MARKETING' });
    expect(body.components[0]).toEqual({
      type: 'HEADER',
      format: 'IMAGE',
      example: { header_handle: ['4::handle'] },
    });
  });

  it('--status asks for the Hindi one only', async () => {
    const h = harness([existing([])]);
    expect(await runWaTemplates(['--status', '--only', NAME], ENV, h.deps)).toBe(0);
    expect(h.text()).toMatch(/mechanic_network_invite +hi +missing/);
    expect(h.text()).not.toMatch(/mechanic_network_invite +en/);
  });
});
