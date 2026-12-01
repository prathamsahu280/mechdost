/**
 * RAM guard (decision 2026-12-01, 1.9 GB server): no runtime source maps, heap caps below the container limits, and
 * the API image uploads its maps to Sentry at build time instead.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..', '..');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
const apiDockerfile = read('apps/api/Dockerfile');
const webDockerfile = read('apps/web/Dockerfile');
const compose = read('deploy/compose.yml');
const workflow = read('.github/workflows/deploy.yml');
const withoutComments = (s: string): string =>
  s
    .split('\n')
    .filter((l) => !l.trim().startsWith('#'))
    .join('\n');

describe('RAM budget', () => {
  it('no production image enables runtime source maps', () => {
    expect(withoutComments(apiDockerfile)).not.toContain('--enable-source-maps');
    expect(withoutComments(webDockerfile)).not.toContain('--enable-source-maps');
    expect(withoutComments(compose)).not.toContain('--enable-source-maps');
  });

  it('sets heap caps with headroom under the container limits', () => {
    expect(apiDockerfile).toContain('NODE_OPTIONS=--max-old-space-size=256');
    expect(webDockerfile).toContain('NODE_OPTIONS=--max-old-space-size=320');
    expect(compose).toContain('NODE_OPTIONS: --max-old-space-size=160');
    expect(compose).toContain('mem_limit: 448m');
    expect(compose).toContain('mem_limit: 512m');
    expect(compose).toContain('mem_limit: 256m');
  });

  it('uploads API source maps to Sentry in the build and deletes them from the image', () => {
    expect(apiDockerfile).toContain('--mount=type=secret,id=sentry_auth_token');
    expect(apiDockerfile).toContain('sentry-cli sourcemaps upload');
    expect(apiDockerfile).toContain("find apps/api/dist -name '*.map' -delete");
    expect(apiDockerfile).not.toMatch(/ARG\s+SENTRY_AUTH_TOKEN/);
  });

  it('the deploy workflow passes the secret and the commit as release to the API image build', () => {
    const api = workflow.slice(
      workflow.indexOf('Build and push the API image'),
      workflow.indexOf('Build and push the website image'),
    );
    expect(api).toContain('sentry_auth_token=${{ secrets.SENTRY_AUTH_TOKEN }}');
    expect(api).toContain('SENTRY_RELEASE=${{ steps.sha.outputs.sha }}');
    expect(api).toContain('SENTRY_PROJECT_API');
  });
});
