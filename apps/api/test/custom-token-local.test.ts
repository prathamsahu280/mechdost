/**
 * Sign-in speed (2026-12-02): with the service-account key file production mounts (`/run/secrets/firebase-admin.json`,
 * deploy/compose.yml), firebase-admin signs custom tokens locally with the private key. Without a key it would call the
 * IAM Credentials `signBlob` API on every sign-in (a network round trip). Proven here with the network switched off.
 */
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFirebasePasswordAuthority } from '../src/auth/password-authority';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('custom tokens', () => {
  it('are signed in-process from the key file: no network call, a few milliseconds', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const dir = mkdtempSync(join(tmpdir(), 'md-sa-'));
    const keyFile = join(dir, 'firebase-admin.json');
    writeFileSync(
      keyFile,
      JSON.stringify({
        type: 'service_account',
        project_id: 'demo-mechdost',
        private_key_id: 'test-key',
        private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        client_email: 'signer@demo-mechdost.iam.gserviceaccount.com',
        client_id: '1',
      }),
    );
    const network = vi.fn(() => Promise.reject(new Error('no network in this test')));
    vi.stubGlobal('fetch', network);
    const authority = createFirebasePasswordAuthority({ projectId: 'demo-mechdost', apiKey: 'k', keyFile });

    const at = performance.now();
    const token = await authority.customToken('uid-1', { staff_2fa: true });
    const ms = performance.now() - at;

    expect(token.split('.')).toHaveLength(3); // a signed JWT
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as {
      uid: string;
      iss: string;
      claims: Record<string, unknown>;
    };
    expect(payload).toMatchObject({
      uid: 'uid-1',
      iss: 'signer@demo-mechdost.iam.gserviceaccount.com',
      claims: { staff_2fa: true },
    });
    expect(network).not.toHaveBeenCalled();
    // A network round trip would be hundreds of ms and the fetch stub is never called; CI runners get 5x headroom.
    expect(ms).toBeLessThan(process.env.CI ? 1000 : 200);
  });
});
