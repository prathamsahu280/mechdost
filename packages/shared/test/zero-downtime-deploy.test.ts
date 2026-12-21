/**
 * Zero-downtime deploys (decision 2026-12-01; evidence: 43 x 502 in Caddy's log during one deploy, 07:30-07:32 UTC).
 * Guards the pieces that make a release invisible to visitors: two slots per app, Caddy retrying and switching by
 * file, the "updating" page, and the release script's order of steps (checked in its DRY_RUN mode).
 */
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const compose = read('deploy/compose.yml');
const caddyfile = read('deploy/Caddyfile');
const workflow = read('.github/workflows/deploy.yml');

function hasBash(): boolean {
  try {
    execFileSync('bash', ['-c', 'true']);
    return true;
  } catch {
    return false;
  }
}

const run = promisify(execFile);
const dryRuns = new Map<string, Promise<string[]>>();

/** Runs the real release script in DRY_RUN mode; async so cases run side by side, and cases that ask the same question share one run. */
function dryRun(files: Record<string, string>, env: Record<string, string>): Promise<string[]> {
  const key = JSON.stringify([files, env]);
  const known = dryRuns.get(key);
  if (known) return known;
  const dir = mkdtempSync(join(tmpdir(), 'md-release-'));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  const out = run('bash', [join(root, 'deploy', 'release.sh'), 'abc123'], {
    env: { PATH: process.env.PATH ?? '', STACK_DIR: dir, DRY_RUN: '1', ...env },
    encoding: 'utf8',
  }).then(({ stdout }) => stdout.split('\n'));
  dryRuns.set(key, out);
  return out;
}

describe('compose: blue and green slots', () => {
  it('has two slots of web and api and no always-on web/api service', () => {
    for (const s of ['web_blue', 'web_green', 'api_blue', 'api_green'])
      expect(compose).toMatch(new RegExp(`^  ${s}:`, 'm'));
    expect(compose).not.toMatch(/^ {2}web:/m);
    expect(compose).not.toMatch(/^ {2}api:/m);
  });

  it('keeps slots out of a plain `up -d` (profiles) and takes each slot tag from its own variable', () => {
    expect(compose).toMatch(/profiles: \[slot-blue\]/);
    expect(compose).toMatch(/profiles: \[slot-green\]/);
    for (const v of ['WEB_BLUE_TAG', 'WEB_GREEN_TAG', 'API_BLUE_TAG', 'API_GREEN_TAG'])
      expect(compose).toContain(v);
  });

  it('mounts the live-slot files and the updating page into Caddy', () => {
    expect(compose).toContain('./slots:/etc/caddy/slots:ro');
    expect(compose).toContain('./errors:/etc/caddy/errors:ro');
  });
});

describe('Caddyfile: waits and shows the updating page instead of a bare 502', () => {
  it('imports the live slot per app and retries for 20 s', () => {
    expect(caddyfile).toContain('import /etc/caddy/slots/web.caddy');
    expect(caddyfile).toContain('import /etc/caddy/slots/api.caddy');
    expect(caddyfile).toMatch(/lb_try_duration 20s/);
    expect(caddyfile).toMatch(/lb_try_interval 250ms/);
    expect(caddyfile).toMatch(/health_uri \/health/);
  });

  it('answers 502/503/504 with the updating page (website) or JSON (API)', () => {
    expect(caddyfile).toMatch(/\{err\.status_code\} in \[502, 503, 504\]/);
    expect(caddyfile).toContain('rewrite * /updating.html');
    expect(caddyfile).toContain('import updating_page');
    expect(caddyfile).toContain('import updating_json');
  });

  it('the updating page is self-contained, English and Hindi, and reloads itself', () => {
    const html = read('deploy/errors/updating.html');
    expect(html).not.toMatch(/(src|href)="https?:/);
    expect(html).toMatch(/location\.reload/);
    expect(html).toMatch(/http-equiv="refresh" content="5"/);
    expect(html).toMatch(/lang="hi"/);
    expect(html).toContain('#ea5728');
  });
});

describe('deploy workflow hands the stack update to release.sh', () => {
  it('copies release.sh and the errors folder, then runs it with the commit tag', () => {
    expect(workflow).toContain('deploy/release.sh');
    expect(workflow).toContain('deploy/errors');
    expect(workflow).toMatch(/\.\/release\.sh '\$TAG'/);
    expect(workflow).not.toMatch(/docker compose up -d --wait/);
  });
});

// Each case spawns bash on the real script: 5–9 s on a loaded Windows machine, so the default 5 s limit flaked.
describe.skipIf(!hasBash()).concurrent('release.sh dry run', { timeout: 60_000 }, () => {
  const env = '.env';
  it('first release: starts the new slot before the old one stops, API before web, switch between', async () => {
    const out = await dryRun({ [env]: 'COMPOSE_PROFILES=api\n' }, { MD_LEGACY: 'web,api' });
    const at = (needle: string, from = 0) => {
      const i = out.findIndex((l, n) => n >= from && l.includes(needle));
      expect(i, needle).toBeGreaterThan(-1);
      return i;
    };
    const apiUp = at('up -d --no-deps --force-recreate api_blue');
    const apiSwitch = at('slots/api.caddy: to api_blue:4000', apiUp);
    const apiStop = at('stop and remove the legacy api container', apiSwitch);
    const webUp = at('up -d --no-deps --force-recreate web_blue', apiStop);
    const webSwitch = at('slots/web.caddy: to web_blue:3000', webUp);
    at('stop and remove the legacy web container', webSwitch);
    expect(out.join('\n')).not.toMatch(/--remove-orphans/);
  });

  it('switches the API only after its /ready answers (startup self-test, decision 2026-12-03); the website on /', async () => {
    const out = (
      await dryRun({ [env]: 'COMPOSE_PROFILES=api\n', '.slots': 'web=blue\napi=green\n' }, {})
    ).join('\n');
    expect(out).toMatch(
      /wget -q -O \/dev\/null -T 10 http:\/\/api_blue:4000\/ready[\s\S]*slots\/api\.caddy: to api_blue/,
    );
    expect(out).toContain('http://web_green:3000/');
    expect(out).not.toContain('api_blue:4000/health');
  });

  it('smoke-tests the new API slot (database reads + junk sign-in) after the switch and before the old slot stops', async () => {
    const out = (
      await dryRun({ [env]: 'COMPOSE_PROFILES=api\n', '.slots': 'web=blue\napi=green\n' }, {})
    ).join('\n');
    expect(out).toMatch(
      /slots\/api\.caddy: to api_blue:4000[\s\S]*smoke api_blue: GET \/v1\/catalogue\/products\?limit=1, GET \/v1\/geo\/pincode\/492001, POST \/v1\/auth\/password[\s\S]*stop -t 30 api_green/,
    );
    // The rollback path exists in the script (restore the previous slot file, reload Caddy, stop the new slot).
    const script = read('deploy/release.sh');
    expect(script).toContain('rolling back to');
    expect(script).toMatch(/smoke_api[\s\S]*caddy_reload[\s\S]*set_slot "\$app" "\$old"/);
  });

  it('the API image health check calls the deep /ready (a dead database path marks the container unhealthy)', () => {
    expect(read('apps/api/Dockerfile')).toMatch(/HEALTHCHECK[\s\S]*:4000\/ready/);
  });

  it('later release: flips to the idle slot and stops the old one after a drain', async () => {
    const out = (
      await dryRun({ [env]: 'COMPOSE_PROFILES=api\n', '.slots': 'web=blue\napi=green\n' }, {})
    ).join('\n');
    expect(out).toContain('up -d --no-deps --force-recreate api_blue');
    expect(out).toContain('up -d --no-deps --force-recreate web_green');
    expect(out).toMatch(/sleep 15[\s\S]*stop -t 30 api_green/);
    expect(out).toMatch(/sleep 15[\s\S]*stop -t 30 web_blue/);
  });

  /**
   * Live 2026-12-01 (first blue-green deploy): the server .env holds exactly `COMPOSE_PROFILES=api`, the detection
   * regex could not match it, so the API was never switched and the worker never restarted. The dry run used to force
   * the API on (`MD_API`), which hid the bug: these cases read the profiles from the .env alone.
   */
  it.each([
    ['COMPOSE_PROFILES=api\n', true],
    ['COMPOSE_PROFILES=api,ops\n', true],
    ['COMPOSE_PROFILES=ops,api\n', true],
    ['COMPOSE_PROFILES="api"\n', true],
    ['COMPOSE_PROFILES=api\r\n', true],
    ['COMPOSE_PROFILES=\n', false],
    ['COMPOSE_PROFILES=apix\n', false],
    ['', false],
  ])('reads the API profile from the .env as written (%j)', async (dotenv, on) => {
    const out = (await dryRun({ [env]: dotenv, '.slots': 'web=blue\napi=green\n' }, { MD_API: '' })).join(
      '\n',
    );
    if (on) {
      expect(out).toContain('up -d --no-deps --force-recreate api_blue');
      expect(out).toContain('up -d --no-deps worker');
    } else {
      expect(out).not.toContain('api_blue');
    }
  });

  it('a CRLF .env with other lines still deploys the API', async () => {
    const dotenv = 'IMAGE_TAG=old\r\nCOMPOSE_PROFILES=api\r\nOTHER=1\r\n';
    const out = (await dryRun({ [env]: dotenv, '.slots': 'web=blue\napi=green\n' }, { MD_API: '' })).join(
      '\n',
    );
    expect(out).toContain('up -d --no-deps --force-recreate api_blue');
  });

  /**
   * Review 2026-12-03: an editor turned the carriage return in the profile line's `tr -d` set into a line break, so a
   * CRLF .env read as "api\r" and the API was silently not deployed (the 2026-12-01 bug). Git Bash's grep hides CRs on
   * Windows, so the dry run alone cannot catch it here: check the bytes too.
   */
  it('the profile line strips carriage returns (byte check)', () => {
    const bytes = readFileSync(join(root, 'deploy', 'release.sh'));
    const line = bytes
      .toString('latin1')
      .split('\n')
      .find((l) => l.startsWith('profiles=$(grep -E'));
    expect(line).toBeDefined();
    expect(line).toMatch(/tr -d '"\r '/);
    expect(line?.endsWith('|| true)')).toBe(true);
  });

  it('refuses a tag with unexpected characters', () => {
    expect(() =>
      execFileSync('bash', [join(root, 'deploy', 'release.sh'), 'a;rm -rf /'], {
        env: { PATH: process.env.PATH ?? '', STACK_DIR: tmpdir(), DRY_RUN: '1' },
        stdio: 'pipe',
      }),
    ).toThrow();
  });
});
