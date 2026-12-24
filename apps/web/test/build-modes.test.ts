import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from 'next/constants';
import { afterEach, describe, expect, it, vi } from 'vitest';
import config from '../next.config';
import { buildModeProblem } from '../src/lib/build-modes';

const REAL = { NEXT_PUBLIC_DATA_MODE: 'api', NEXT_PUBLIC_AUTH_MODE: 'firebase' };
const DEMO = { NEXT_PUBLIC_DATA_MODE: 'demo', NEXT_PUBLIC_AUTH_MODE: 'demo' };

describe('a production build says which website it is', () => {
  it('takes the real site and the demo, each by name', () => {
    expect(buildModeProblem(REAL)).toBeNull();
    expect(buildModeProblem(DEMO)).toBeNull();
  });

  it('refuses a switch that is missing, empty or misspelled, and names it', () => {
    for (const name of ['NEXT_PUBLIC_DATA_MODE', 'NEXT_PUBLIC_AUTH_MODE'])
      for (const value of [undefined, '', 'API', 'real', 'firebase ', ' demo'])
        expect(buildModeProblem({ ...REAL, [name]: value }), `${name}=${String(value)}`).toContain(name);
    expect(buildModeProblem({})).toMatch(/DATA_MODE is not set.*AUTH_MODE is not set/);
  });
});

describe('next.config.ts asks at the right moment', () => {
  const argv = process.argv;
  const load = (phase: string, command: string, env: Record<string, string>) => {
    process.argv = ['node', 'next', command];
    for (const name of Object.keys(REAL)) vi.stubEnv(name, env[name]);
    return () => config(phase);
  };
  afterEach(() => {
    process.argv = argv;
    vi.unstubAllEnvs();
  });

  it('stops `next build` without the switches', () => {
    expect(load(PHASE_PRODUCTION_BUILD, 'build', {})).toThrow(/does not say which website/);
    expect(load(PHASE_PRODUCTION_BUILD, 'build', { ...REAL, NEXT_PUBLIC_AUTH_MODE: '' })).toThrow(
      /AUTH_MODE/,
    );
    expect(load(PHASE_PRODUCTION_BUILD, 'build', REAL)).not.toThrow();
    expect(load(PHASE_PRODUCTION_BUILD, 'build', DEMO)).not.toThrow();
  });

  it('leaves `next dev`, `next start` and `next typegen` (lint, typecheck) alone', () => {
    expect(load(PHASE_DEVELOPMENT_SERVER, 'dev', {})).not.toThrow();
    expect(load(PHASE_PRODUCTION_SERVER, 'start', {})).not.toThrow();
    // `next typegen` loads the config in the build phase and builds nothing.
    expect(load(PHASE_PRODUCTION_BUILD, 'typegen', {})).not.toThrow();
  });
});

describe('the image for customers (Dockerfile, source check)', () => {
  const dockerfile = readFileSync(resolve(__dirname, '..', 'Dockerfile'), 'utf8').replaceAll('\r', '');

  it('has no fallback for the two switches', () => {
    for (const name of Object.keys(REAL)) expect(dockerfile).toMatch(new RegExp(`^ARG ${name}$`, 'm'));
  });

  /** The browser suites may ask for `demo` by name; an image is only ever the customers' website (review 2026-12-24). */
  it('stops before the build unless they are exactly api and firebase', () => {
    const stop = dockerfile.split('\n\n').flatMap((part) => part.split(/\n(?=RUN |ENV |# )/));
    const check = stop.find((text) => text.startsWith('RUN if [ "$NEXT_PUBLIC_DATA_MODE"')) ?? '';
    expect(check).toMatch(
      /!= api \] \|\| \[ "\$NEXT_PUBLIC_AUTH_MODE" != firebase \]; then[^;]+; exit 1; fi/,
    );
    expect(dockerfile.indexOf(check)).toBeLessThan(dockerfile.indexOf('pnpm --filter @mechdost/web build'));
  });

  it('is shown with both of them in the example at the top of the file', () => {
    const [example = ''] = dockerfile.split('FROM ');
    for (const [name, value] of Object.entries(REAL))
      expect(example).toContain(`--build-arg ${name}=${value}`);
  });
});
