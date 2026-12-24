import type { RedisLike } from '../src/rate-limit/redis-rest';

/** The two scripts of the shared limiter on a map, without expiry: what a key held stays, so a test sees what weighs on. */
export function fakeRedis(opts: { fail?: boolean } = {}) {
  const data = new Map<string, number>();
  const calls: string[][] = [];
  const store: RedisLike = {
    // Runs HIT_SCRIPT's steps: INCRBY KEYS[1] ARGV[1]; PEXPIRE KEYS[1] ARGV[2]; GET KEYS[2].
    eval: (_script: string, keys: string[], args: (string | number)[]) => {
      if (opts.fail) return Promise.reject(new Error('ERR max requests limit exceeded'));
      const [cur, prev] = keys;
      calls.push(['incrby', cur ?? '', String(args[0])], ['pexpire', cur ?? '', String(args[1])]);
      const v = (data.get(cur ?? '') ?? 0) + Number(args[0]);
      data.set(cur ?? '', v);
      return Promise.resolve([v, data.get(prev ?? '') ?? 0]);
    },
    del: (...keys: string[]) => {
      if (opts.fail) return Promise.reject(new Error('down'));
      for (const k of keys) data.delete(k);
      return Promise.resolve(keys.length);
    },
  };
  return { store, data, calls };
}
