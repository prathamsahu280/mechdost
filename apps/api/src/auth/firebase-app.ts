import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';

/**
 * The one Firebase Admin app of this process (token checks, custom tokens, Realtime Database).
 *
 * - With a service-account key file (`GOOGLE_APPLICATION_CREDENTIALS`): production mounts it read-only at
 *   `/run/secrets/firebase-admin.json` (deploy/compose.yml; config refuses any other path in production), local
 *   development points at a file outside the repo. Custom tokens are then signed in-process with its private key, no
 *   network call (test/custom-token-local.test.ts, sign-in speed 2026-12-02).
 * - Without a key file firebase-admin falls back to application-default credentials and signs custom tokens through
 *   the IAM Credentials API (`signBlob`), one network round trip per sign-in; only the emulator runs that way now.
 */
export function firebaseAdminApp(opts: {
  projectId: string;
  keyFile?: string | null;
  databaseURL?: string;
}): App {
  const existing = getApps()[0];
  if (existing) return existing;
  return initializeApp({
    projectId: opts.projectId,
    ...(opts.keyFile ? { credential: cert(opts.keyFile) } : {}),
    ...(opts.databaseURL ? { databaseURL: opts.databaseURL } : {}),
  });
}
