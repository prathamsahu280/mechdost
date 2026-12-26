import { defineConfig, devices } from '@playwright/test';

/**
 * The invited mechanic's screens on the real-sign-in build with the pretend API (`e2e/state-audit/mechanic-form.shots.ts`):
 * the pop-up, the one-screen join and the visitor's card. Build first with
 * `STATE_AUDIT_API_ORIGIN=http://127.0.0.1:3190 node scripts/state-audit-api-build.mjs`; screenshots with
 * `MECHANIC_FORM_SHOTS=<dir>`. Own ports (web 4197, pretend API 3190), so it never meets another run.
 */
process.env.STATE_AUDIT_API_ORIGIN ??= 'http://127.0.0.1:3190';
const port = process.env.MECHANIC_FORM_PORT ?? '4197';
export default defineConfig({
  testDir: './e2e/state-audit',
  testMatch: '**/mechanic-form.shots.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  outputDir: 'test-results/mechanic-form',
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'off', screenshot: 'off', ...devices['Desktop Chrome'] },
  globalSetup: './e2e/state-audit/api-mode/server-mock-setup.ts',
  projects: [{ name: 'mechanic-form' }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: process.env.NEXT_DIST_DIR ?? '.next-api' },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
