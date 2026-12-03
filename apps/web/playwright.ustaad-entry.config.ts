import { defineConfig, devices } from '@playwright/test';

/**
 * Mechanic Network staff view, "Back to MechDost" and entry links (`e2e/state-audit/ustaad-entry.shots.ts`,
 * `USTAAD_ENTRY_SHOTS=<dir>` for screenshots). Same mocked API and signed-in sessions as
 * `playwright.state-audit-api.config.ts`; the server runs the real-mode build from `NEXT_DIST_DIR` (default `.next-api`).
 */
const port = process.env.ROUND2_PORT ?? '3101';
export default defineConfig({
  testDir: './e2e/state-audit',
  testMatch: '**/ustaad-entry.shots.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  outputDir: 'test-results/ustaad-entry-raw',
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'off', screenshot: 'off', ...devices['Desktop Chrome'] },
  globalSetup: './e2e/state-audit/api-mode/server-mock-setup.ts',
  projects: [{ name: 'ustaad-entry' }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: process.env.NEXT_DIST_DIR ?? '.next-api' },
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
