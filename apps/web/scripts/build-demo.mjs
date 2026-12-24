// Builds the website on made-up data (`pnpm --filter @mechdost/web build:demo`): the demo has to be asked for by name, a build
// without the two switches stops (`src/lib/build-modes.ts`). Goes with the last stage of docs/plans/demo-mode-removal.md.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const { status } = spawnSync('pnpm', ['build'], {
  cwd: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, NEXT_PUBLIC_DATA_MODE: 'demo', NEXT_PUBLIC_AUTH_MODE: 'demo' },
});
process.exit(status ?? 1);
