import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ZOD_JITLESS_SCRIPT } from '@/lib/zod-jitless';

describe('zod jitless head script', () => {
  it('sets jitless on the config object zod reads, keeping other settings', () => {
    const sandbox: { globalThis?: unknown; __zod_globalConfig?: Record<string, unknown> } = {
      __zod_globalConfig: { keep: 1 },
    };
    sandbox.globalThis = sandbox;
    runInNewContext(ZOD_JITLESS_SCRIPT, sandbox);
    expect(sandbox.__zod_globalConfig).toEqual({ keep: 1, jitless: true });
  });

  it('creates the config object when none exists yet', () => {
    const sandbox: { globalThis?: unknown; __zod_globalConfig?: Record<string, unknown> } = {};
    sandbox.globalThis = sandbox;
    runInNewContext(ZOD_JITLESS_SCRIPT, sandbox);
    expect(sandbox.__zod_globalConfig).toEqual({ jitless: true });
  });
});
