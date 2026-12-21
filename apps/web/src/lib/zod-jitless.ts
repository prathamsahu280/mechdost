/**
 * Zod 4 probes `new Function("")` when a schema is built, to decide whether it may compile a fast parser. Our CSP has no
 * 'unsafe-eval' (and never will), so on every page that builds a schema in the browser the probe is blocked and logs
 * "Content Security Policy blocks the use of eval" (PageSpeed best-practices, 2026-12-21). Zod reads its settings from
 * `globalThis.__zod_globalConfig` the moment its core module loads, so setting `jitless` there before any bundle runs
 * skips the probe and parses with the plain interpreter (the same results, a little slower on huge inputs). Inline in
 * the head, before React, so no module order can beat it; the server is untouched.
 */
export const ZOD_JITLESS_SCRIPT = `(function(){var g=globalThis;g.__zod_globalConfig=g.__zod_globalConfig||{};g.__zod_globalConfig.jitless=true;})();`;
