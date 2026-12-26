import { parseArgs } from 'node:util';
import { z } from 'zod';
import type { WhatsAppTemplateKey } from '@mechdost/shared/whatsapp';
import {
  buildMetaTemplates,
  metaTemplateProblems,
  missingTemplates,
  parseMetaTemplateList,
  categoriesByKey,
  statusesByKey,
  type BuiltMetaTemplate,
  type WhatsAppTemplateCategories,
  type MetaTemplateRow,
  type WhatsAppTemplateStatuses,
} from '@mechdost/shared/whatsapp-meta';

/**
 * `pnpm wa:templates` (decision 2026-11-16; Q173): reads the WhatsApp template catalogue, checks it against Meta's
 * rules and, only when told to, creates the templates Meta does not have yet.
 *   (default) --dry-run   print what would be created; no network, no credentials
 *   --status [--save]     read the account's templates and print their approval status; --save stores it for the
 *                         worker's send gate (Admin → Notifications shows it)
 *   --include <name>      with --submit: also a template that is kept asleep on purpose (`ASLEEP`)
 *   --only <name>[,…]     only these Meta names, with --submit, --status or the dry run; an unknown name stops the run
 *   --submit --yes        create the missing templates (never edits or deletes an existing one); an image header listed in
 *                         `SAMPLE_IMAGE` gets its brand sample uploaded to Meta first
 * Credentials come from env by name only; the token is never printed (every output line is scrubbed).
 */
export interface CliDeps {
  fetchImpl: typeof fetch;
  out: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
  /** Writes the catalogue statuses to the database (`--status --save`). */
  saveStatuses?: (
    statuses: WhatsAppTemplateStatuses,
    categories: WhatsAppTemplateCategories,
  ) => Promise<void>;
  /** Reads a sample picture from the repo (`SAMPLE_IMAGE`), for templates with an image header. */
  readSample?: (repoPath: string) => Promise<Uint8Array>;
}

/**
 * Built but not wanted yet: `--submit` leaves these out unless named with `--include`. The held-post photo version waits for an
 * image-safety check on Mechanic Network uploads (Q-U6; lead 2026-12-22).
 */
const ASLEEP: ReadonlySet<WhatsAppTemplateKey> = new Set(['staff.ustaad_held_post_photo']);

/**
 * The example picture Meta reviews with an image-header template: always a MechDost brand picture from the repo, never
 * anything a member posted. An image template that is not listed is submitted by hand (runbook, picture welcomes).
 */
const SAMPLE_IMAGE: Partial<Record<WhatsAppTemplateKey, string | Partial<Record<'en' | 'hi', string>>>> = {
  'staff.ustaad_held_post_photo': 'apps/web/public/brand/icons/og-image.png',
  // A campaign's picture has words in it, so each language has its own (founder's picks, 2026-12-25). Five of them exist in Hindi only.
  'outreach.mechanic_invite': { hi: 'apps/web/public/wa/outreach/mechanic-invite-hi.png' },
  'outreach.mechanic_invite_ask': { hi: 'apps/web/public/wa/outreach/mechanic-ask-hi.png' },
  'outreach.mechanic_invite_name': { hi: 'apps/web/public/wa/outreach/mechanic-name-hi.png' },
  'outreach.mechanic_invite_inside': { hi: 'apps/web/public/wa/outreach/mechanic-inside-hi.png' },
  'outreach.mechanic_form_left': { hi: 'apps/web/public/wa/outreach/mechanic-form-hi.png' },
  'offer.launch': {
    en: 'apps/web/public/wa/offers/launch-en.png',
    hi: 'apps/web/public/wa/offers/launch-hi.png',
  },
  'offer.launch_parts': { hi: 'apps/web/public/wa/offers/launch-parts-hi.png' },
};
const samplePathOf = (t: BuiltMetaTemplate): string | undefined => {
  const sample = SAMPLE_IMAGE[t.key];
  return typeof sample === 'object' ? sample[t.payload.language] : sample;
};

const Env = z.object({
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().regex(/^\d{5,30}$/),
  WHATSAPP_API_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/)
    .default('v23.0'),
  /** Sending token reused unless a separate management token is set. */
  token: z.string().min(20),
});

const RETRYABLE_CODES = new Set([4, 17, 613, 80008, 130429, 131056]);
const MAX_ATTEMPTS = 4;
const EXISTS_SUBCODES = new Set([2388024]);

interface GraphReply {
  ok: boolean;
  status: number;
  json: unknown;
}

/** `.env.example` ships empty values (`NAME=`); an empty variable counts as unset. */
function filled(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : value;
}

function errorOf(json: unknown): { code?: number; subcode?: number; message?: string } {
  const e = (json as { error?: { code?: number; error_subcode?: number; message?: string } } | null)?.error;
  return { code: e?.code, subcode: e?.error_subcode, message: e?.message };
}

export async function runWaTemplates(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  deps: CliDeps,
): Promise<number> {
  const secrets = [env.WHATSAPP_MANAGEMENT_TOKEN, env.WHATSAPP_ACCESS_TOKEN].filter(
    (s): s is string => typeof s === 'string' && s.length > 0,
  );
  const say = (line: string) => {
    let safe = line;
    for (const s of secrets) safe = safe.split(s).join('[token]');
    deps.out(safe);
  };

  let values: {
    'dry-run'?: boolean;
    status?: boolean;
    save?: boolean;
    submit?: boolean;
    edit?: string;
    include?: string[];
    only?: string;
    yes?: boolean;
  };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        'dry-run': { type: 'boolean' },
        status: { type: 'boolean' },
        save: { type: 'boolean' },
        submit: { type: 'boolean' },
        edit: { type: 'string' },
        include: { type: 'string', multiple: true },
        only: { type: 'string' },
        yes: { type: 'boolean' },
      },
      allowPositionals: false,
    }));
  } catch (error) {
    say(error instanceof Error ? error.message : 'bad arguments');
    return 2;
  }
  const modes = [values['dry-run'], values.status, values.submit, values.edit !== undefined].filter(
    Boolean,
  ).length;
  if (modes > 1) {
    say('Pick one mode: --dry-run, --status, --submit or --edit.');
    return 2;
  }
  if (values.save && !values.status) {
    say('--save only works with --status.');
    return 2;
  }
  if (values.submit && !values.yes) {
    say('--submit creates templates on your Meta account. Re-run with --yes once you have read the dry run.');
    return 2;
  }
  if (values.edit !== undefined && !values.yes) {
    say(
      '--edit changes approved templates on your Meta account (Meta reviews them again). Re-run with --yes.',
    );
    return 2;
  }

  // Never the whole catalogue by mistake: an empty or misspelt list stops the run instead of being ignored.
  const catalogue = buildMetaTemplates();
  const only = values.only === undefined ? null : new Set(values.only.split(',').map((n) => n.trim()));
  if (only) {
    if (values.edit !== undefined || values.save) {
      say('--only works with --submit, --status or the dry run, not with --edit or --save.');
      return 2;
    }
    const unknown = [...only].filter((n) => !catalogue.some((t) => t.payload.name === n));
    if (unknown.length > 0) {
      say(`Nothing done: not in the catalogue: ${unknown.map((n) => n || '(empty name)').join(', ')}`);
      return 1;
    }
  }
  const picked = (name: string) => only === null || only.has(name);
  const wanted = catalogue.filter((t) => picked(t.payload.name));
  const problems = wanted.flatMap((t) =>
    metaTemplateProblems(t.payload).map((p) => `${t.payload.name}/${t.payload.language}: ${p}`),
  );

  if (!values.status && !values.submit && values.edit === undefined) {
    say('Dry run: nothing is sent to Meta.');
    for (const t of wanted) {
      const { name, language, category, components } = t.payload;
      const body = components.find((c) => c.type === 'BODY');
      const button = components.find((c) => c.type === 'BUTTONS');
      const own = metaTemplateProblems(t.payload);
      say(
        `${own.length === 0 ? 'ok     ' : 'PROBLEM'} ${name}  ${language}  ${category}` +
          (button?.type === 'BUTTONS'
            ? `  ${button.buttons
                .map((b) => (b.type === 'URL' ? `button "${b.text}" -> ${b.url}` : `reply "${b.text}"`))
                .join('  ')}`
            : ''),
      );
      if (components.some((c) => c.type === 'HEADER'))
        say(`        image header, sample: ${samplePathOf(t) ?? 'none here, submit it by hand (runbook)'}`);
      if (body?.type === 'BODY') {
        say(`        ${body.text}`);
        say(`        samples: ${(body.example?.body_text[0] ?? []).join(', ')}`);
      }
      for (const p of own) say(`        problem: ${p}`);
    }
    const names = new Set(wanted.map((t) => t.payload.name)).size;
    const languages = [...new Set(wanted.map((t) => t.payload.language))];
    say(
      `${String(wanted.length)} template(s) (${String(names)} names${wanted.length === names * languages.length ? ` x ${languages.join(', ')}` : ', not all in both languages'}); ${String(problems.length)} problem(s).`,
    );
    return problems.length === 0 ? 0 : 1;
  }

  const parsedEnv = Env.safeParse({
    WHATSAPP_BUSINESS_ACCOUNT_ID: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
    WHATSAPP_API_VERSION: filled(env.WHATSAPP_API_VERSION),
    token: filled(env.WHATSAPP_MANAGEMENT_TOKEN) ?? filled(env.WHATSAPP_ACCESS_TOKEN),
  });
  if (!parsedEnv.success) {
    say(
      'Set WHATSAPP_BUSINESS_ACCOUNT_ID (digits), a token in WHATSAPP_ACCESS_TOKEN or WHATSAPP_MANAGEMENT_TOKEN ' +
        '(needs whatsapp_business_management) and optionally WHATSAPP_API_VERSION.',
    );
    return 2;
  }
  const cfg = parsedEnv.data;
  const base = `https://graph.facebook.com/${cfg.WHATSAPP_API_VERSION}/${cfg.WHATSAPP_BUSINESS_ACCOUNT_ID}/message_templates`;

  async function graph(method: 'GET' | 'POST', url: string, body?: unknown): Promise<GraphReply> {
    for (let attempt = 1; ; attempt += 1) {
      let reply: GraphReply;
      try {
        const res = await deps.fetchImpl(url, {
          method,
          headers: {
            authorization: `Bearer ${cfg.token}`,
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(15_000),
        });
        reply = { ok: res.ok, status: res.status, json: await res.json().catch(() => ({})) };
      } catch {
        reply = { ok: false, status: 0, json: {} };
      }
      const { code } = errorOf(reply.json);
      const transient =
        reply.status === 0 ||
        reply.status === 429 ||
        reply.status >= 500 ||
        (code !== undefined && RETRYABLE_CODES.has(code));
      if (reply.ok || !transient || attempt >= MAX_ATTEMPTS) return reply;
      await deps.sleep(1000 * 2 ** (attempt - 1));
    }
  }

  /**
   * Meta's resumable upload for a template sample: the token's app id, an upload session, then the bytes. Returns the handle, or
   * null (the reason is printed). One upload per picture and run.
   */
  const sampleHandles = new Map<string, string>();
  async function uploadSample(repoPath: string): Promise<string | null> {
    const known = sampleHandles.get(repoPath);
    if (known) return known;
    if (!deps.readSample) return null;
    const bytes = await deps.readSample(repoPath);
    const root = `https://graph.facebook.com/${cfg.WHATSAPP_API_VERSION}`;
    const text = (r: GraphReply, key: string) => {
      const v = (r.json as Record<string, unknown> | null)?.[key];
      return r.ok && typeof v === 'string' ? v : null;
    };
    const refused = (step: string, r: GraphReply) => {
      say(
        `sample picture, ${step}: HTTP ${String(r.status)}, Meta code ${String(errorOf(r.json).code ?? '-')}`,
      );
      return null;
    };
    const app = await graph('GET', `${root}/app?fields=id`);
    const appId = text(app, 'id');
    if (!appId) return refused('app id', app);
    const session = await graph(
      'POST',
      `${root}/${encodeURIComponent(appId)}/uploads?file_name=sample.png&file_length=${String(bytes.byteLength)}&file_type=image%2Fpng`,
    );
    const sessionId = text(session, 'id');
    if (!sessionId) return refused('upload session', session);
    let sent: GraphReply;
    try {
      const res = await deps.fetchImpl(`${root}/${sessionId}`, {
        method: 'POST',
        headers: { authorization: `OAuth ${cfg.token}`, file_offset: '0' },
        body: new Uint8Array(bytes),
        signal: AbortSignal.timeout(30_000),
      });
      sent = { ok: res.ok, status: res.status, json: await res.json().catch(() => ({})) };
    } catch {
      sent = { ok: false, status: 0, json: {} };
    }
    const h = text(sent, 'h');
    if (!h) return refused('upload', sent);
    sampleHandles.set(repoPath, h);
    return h;
  }

  async function listAll(): Promise<MetaTemplateRow[] | null> {
    const rows: MetaTemplateRow[] = [];
    let after: string | null = null;
    for (let page = 0; page < 50; page += 1) {
      const query = `fields=name,language,status,category,id&limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`;
      const reply = await graph('GET', `${base}?${query}`);
      if (!reply.ok) {
        const e = errorOf(reply.json);
        say(
          `Could not read templates: HTTP ${String(reply.status)}, Meta code ${String(e.code ?? '-')}: ${e.message ?? ''}`,
        );
        return null;
      }
      let parsed: ReturnType<typeof parseMetaTemplateList>;
      try {
        parsed = parseMetaTemplateList(reply.json);
      } catch {
        say('Meta returned a template list in an unexpected shape.');
        return null;
      }
      rows.push(...parsed.items);
      if (!parsed.after) return rows;
      after = parsed.after;
    }
    return rows;
  }

  if (values.status) {
    const all = await listAll();
    if (!all) return 1;
    const rows = all.filter((r) => picked(r.name));
    say('name                       language  status       category');
    const owned = new Set(wanted.map((t) => `${t.payload.name}/${t.payload.language}`));
    for (const r of rows) {
      say(
        `${r.name.padEnd(26)} ${r.language.padEnd(9)} ${r.status.toLowerCase().padEnd(12)} ${(r.category ?? '').toLowerCase()}${owned.has(`${r.name}/${r.language}`) ? '' : '  (not in catalogue)'}`,
      );
    }
    for (const m of missingTemplates(wanted, rows)) {
      say(
        `${m.payload.name.padEnd(26)} ${m.payload.language.padEnd(9)} missing      (in catalogue, not on Meta)`,
      );
    }
    if (values.save) {
      if (!deps.saveStatuses) {
        say('--save needs DATABASE_URL.');
        return 2;
      }
      await deps.saveStatuses(statusesByKey(rows), categoriesByKey(rows));
      say('Statuses saved: Admin → Notifications shows them and the worker sends only approved templates.');
    }
    return 0;
  }

  // --edit name/lang[,name/lang…] --yes (2026-12-08): send the catalogue's current text to Meta for templates that
  // already exist, keeping their names (Meta reviews the edit again; the category is left to Meta). Used when only one
  // language's wording changed, so the other language and the senders stay untouched.
  if (values.edit !== undefined) {
    const labels = values.edit
      .split(',')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    const byLabel = new Map(wanted.map((t) => [`${t.payload.name}/${t.payload.language}`, t]));
    const unknown = labels.filter((l) => !byLabel.has(l));
    if (labels.length === 0 || unknown.length > 0) {
      say(`Nothing edited: not in the catalogue: ${unknown.join(', ') || '(none given)'}`);
      return 1;
    }
    const withImage = labels.filter((l) =>
      byLabel.get(l)?.payload.components.some((c) => c.type === 'HEADER'),
    );
    if (withImage.length > 0) {
      say(`Nothing edited: image-header templates are edited by hand on Meta: ${withImage.join(', ')}`);
      return 1;
    }
    const own = labels.flatMap((l) => problems.filter((p) => p.startsWith(`${l}:`)));
    if (own.length > 0) {
      for (const p of own) say(`problem: ${p}`);
      say('Nothing edited: fix the problems above first.');
      return 1;
    }
    const rows = await listAll();
    if (!rows) return 1;
    const idOf = new Map(rows.map((r) => [`${r.name}/${r.language}`, r.id]));
    const statusOf = new Map(rows.map((r) => [`${r.name}/${r.language}`, r.status.toUpperCase()]));
    const absent = labels.filter((l) => !idOf.get(l));
    if (absent.length > 0) {
      say(`Nothing edited: not on Meta: ${absent.join(', ')} (create it with --submit --yes)`);
      return 1;
    }
    let editFailed = 0;
    for (const label of labels) {
      const t = byLabel.get(label);
      const id = idOf.get(label);
      if (!t || !id) continue;
      const reply = await graph(
        'POST',
        `https://graph.facebook.com/${cfg.WHATSAPP_API_VERSION}/${encodeURIComponent(id)}`,
        {
          components: t.payload.components,
          // Meta takes a category change only on a rejected template (e.g. INCORRECT_CATEGORY after a review).
          ...(statusOf.get(label) === 'REJECTED' ? { category: t.payload.category } : {}),
        },
      );
      if (reply.ok) {
        say(`edited ${label}: Meta reviews it again (run --status --save once it is approved)`);
        continue;
      }
      editFailed += 1;
      const e = errorOf(reply.json);
      say(
        `FAILED ${label}: HTTP ${String(reply.status)}, Meta code ${String(e.code ?? '-')}/${String(e.subcode ?? '-')}: ${e.message ?? ''}`,
      );
    }
    say(`${String(labels.length - editFailed)} of ${String(labels.length)} edited.`);
    return editFailed === 0 ? 0 : 1;
  }

  // --submit --yes
  if (problems.length > 0) {
    for (const p of problems) say(`problem: ${p}`);
    say('Nothing submitted: fix the problems above first.');
    return 1;
  }
  const rows = await listAll();
  if (!rows) return 1;
  // An image header needs Meta's own upload handle for its example picture. Without a brand sample in the repo the lead submits
  // the template by hand (runbook whatsapp-templates.md, picture welcomes).
  const hasHeader = (t: (typeof wanted)[number]) =>
    t.payload.components.some((c) => c.type === 'HEADER') && !(samplePathOf(t) && deps.readSample);
  const asleep = (t: (typeof wanted)[number]) =>
    ASLEEP.has(t.key) && !(values.include ?? []).includes(t.payload.name);
  const absent = missingTemplates(wanted, rows);
  for (const t of absent.filter(asleep))
    say(
      `skipped ${t.payload.name}/${t.payload.language}: kept asleep on purpose (--include ${t.payload.name})`,
    );
  const missing = absent.filter((t) => !asleep(t));
  for (const t of missing.filter(hasHeader))
    say(`skipped ${t.payload.name}/${t.payload.language}: image header (submit it by hand, see the runbook)`);
  const todo = missing.filter((t) => !hasHeader(t));
  if (todo.length === 0) {
    say('Nothing to submit: every catalogue template already exists on Meta or was skipped above.');
    return 0;
  }
  say(`Creating on Meta: ${todo.map((t) => `${t.payload.name}/${t.payload.language}`).join(', ')}`);
  let failed = 0;
  for (const t of todo) {
    const label = `${t.payload.name}/${t.payload.language}`;
    const samplePath = samplePathOf(t);
    let payload = t.payload;
    if (samplePath && t.payload.components.some((c) => c.type === 'HEADER')) {
      const sampleHandle = await uploadSample(samplePath);
      if (!sampleHandle) {
        failed += 1;
        say(`FAILED ${label}: Meta did not take the sample picture, so the template was not submitted.`);
        continue;
      }
      payload = {
        ...t.payload,
        components: t.payload.components.map((c) =>
          c.type === 'HEADER' ? { ...c, example: { header_handle: [sampleHandle] } } : c,
        ),
      };
    }
    const reply = await graph('POST', base, payload);
    if (reply.ok) {
      const r = reply.json as { id?: string; status?: string; category?: string };
      say(
        `created ${label}: id ${r.id ?? '-'}, status ${(r.status ?? '').toLowerCase()}, category ${(r.category ?? '').toLowerCase()}`,
      );
      continue;
    }
    const e = errorOf(reply.json);
    if (e.subcode !== undefined && EXISTS_SUBCODES.has(e.subcode)) {
      say(`already exists ${label}`);
      continue;
    }
    failed += 1;
    say(
      `FAILED ${label}: HTTP ${String(reply.status)}, Meta code ${String(e.code ?? '-')}/${String(e.subcode ?? '-')}: ${e.message ?? ''}`,
    );
  }
  say(
    `${String(todo.length - failed)} of ${String(todo.length)} submitted. Run --status in a few minutes for the review result.`,
  );
  return failed === 0 ? 0 : 1;
}
