/**
 * `pnpm ops:purge-cache [--tags catalogue,content,...]` (spec 16 "Database egress", 2026-12-15): clears the public
 * caches of the tags (default `catalogue`) in the API's Redis and asks the website to refresh the matching tags. Run it
 * after anything that writes the catalogue outside the API: the `db:*` scripts (price sheet, bulk list, MRP exempt, seeds).
 * The importers (`db:import:*`) print a reminder to run it; without it the shop shows the change within ~10 minutes. Needs the same settings as the API (`UPSTASH_REDIS_REST_*`, `REVALIDATE_SECRET`, `WEB_INTERNAL_URL` or the site
 * address); with none of them it says so and does nothing. Never prints a value.
 */
import { ConfigError, loadConfig } from '../config';
import { backgroundInvalidator, publicCacheFromConfig } from '../cache/from-config';
import { CACHE_TAGS, type CacheTag } from '../cache/public-cache-rules';

const out = (line: string) => process.stdout.write(`${line}\n`);

function parseTags(args: readonly string[]): CacheTag[] | string {
  const i = args.indexOf('--tags');
  if (i < 0) return ['catalogue'];
  const wanted = (args[i + 1] ?? '').split(',').filter(Boolean);
  const known = wanted.filter((t): t is CacheTag => (CACHE_TAGS as readonly string[]).includes(t));
  if (wanted.length === 0 || known.length !== wanted.length)
    return `unknown or missing tags; use any of: ${CACHE_TAGS.join(', ')}`;
  return known;
}

let config;
try {
  config = loadConfig(process.env);
} catch (err) {
  if (err instanceof ConfigError) {
    process.stderr.write(`Settings are not valid: ${err.issues.join('; ')}\n`);
    process.exit(1);
  }
  throw err;
}
const tags = parseTags(process.argv.slice(2));
if (typeof tags === 'string') {
  process.stderr.write(`${tags}\n`);
  process.exit(1);
}
if (!config.upstash && !config.revalidateSecret) {
  out(
    'No cache settings here (UPSTASH_REDIS_REST_*, REVALIDATE_SECRET): nothing to clear from this machine.',
  );
  process.exit(0);
}
await backgroundInvalidator(publicCacheFromConfig(config), config)(tags);
out(`Cleared the public cache tags: ${tags.join(', ')}. The next visit loads them fresh.`);
// The invalidator keeps a 5 s retry timer for bumps Redis could not take; give a failed bump one more try, then leave.
setTimeout(() => process.exit(0), 6_000).unref();
