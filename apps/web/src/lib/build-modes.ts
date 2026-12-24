/**
 * The two switches that decide which website a build is: real data and real sign-in, or the made-up demo. Until
 * 2026-12-24 a build without them was silently the demo, so a deploy that lost one would have published made-up products
 * or a sign-in with known passwords. Now a production build must name both; `next.config.ts` stops it otherwise. The demo
 * is asked for by name (`pnpm --filter @mechdost/web build:demo`) until its last stage (docs/plans/demo-mode-removal.md).
 */
const CHOICES = {
  NEXT_PUBLIC_DATA_MODE: ['api', 'demo'],
  NEXT_PUBLIC_AUTH_MODE: ['firebase', 'demo'],
} as const;

/** What is wrong with the switches of this build, or null. An empty value is unset: Docker passes a missing build argument so. */
export function buildModeProblem(env: Readonly<Record<string, string | undefined>>): string | null {
  const wrong = Object.entries(CHOICES).flatMap(([name, choices]) => {
    const value = env[name] ?? '';
    return (choices as readonly string[]).includes(value)
      ? []
      : [`${name} is ${value === '' ? 'not set' : `"${value}"`}: it must be ${choices.join(' or ')}`];
  });
  return wrong.length === 0
    ? null
    : `This build does not say which website it is. ${wrong.join('. ')}. Customers get api and firebase; ` +
        'for the made-up demo run `pnpm --filter @mechdost/web build:demo`.';
}
