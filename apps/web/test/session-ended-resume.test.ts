/**
 * A revoked-token answer with a saved device key (decision 2026-11-29): the browser first asks the server to resume the
 * device (a password change that this device was chosen to survive). The site session is ended only when that is
 * refused; with no key the old behaviour stays (end at once).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = {
  session: true,
  cleared: 0,
  key: null as string | null,
  resumed: true,
  offline: false,
  resumeCalls: 0,
  firebaseSignedOut: 0,
};

vi.mock('../src/lib/auth/mode', () => ({ AUTH_MODE: 'firebase' }));
vi.mock('../src/demo/session', () => ({
  sessionSnapshot: () => (state.session ? { id: 'a1' } : null),
}));
vi.mock('../src/lib/auth/sign-out', () => ({
  forgetAccountOnDevice: () => {
    state.session = false;
    state.cleared += 1;
  },
}));
vi.mock('../src/lib/auth/device-key', () => ({ readDeviceKey: () => state.key }));
vi.mock('../src/lib/auth/session-ended-flag', () => ({ markSessionEnded: () => undefined }));
vi.mock('../src/lib/auth/firebase-client', () => ({
  signOutReal: () => {
    state.firebaseSignedOut += 1;
    return Promise.resolve();
  },
  resumeDeviceOutcome: () => {
    state.resumeCalls += 1;
    return Promise.resolve(state.resumed ? 'resumed' : state.offline ? 'offline' : 'refused');
  },
}));

beforeEach(() => {
  Object.assign(state, {
    session: true,
    cleared: 0,
    key: null,
    resumed: true,
    offline: false,
    resumeCalls: 0,
    firebaseSignedOut: 0,
  });
  vi.stubGlobal('document', { documentElement: { lang: 'en' } });
});
const settle = () => new Promise((r) => setTimeout(r, 20));

describe('noteApiAnswer with a device key', () => {
  it('a successful resume keeps the site session', async () => {
    state.key = 'A'.repeat(43);
    const { noteApiAnswer } = await import('../src/lib/auth/session-ended');
    noteApiAnswer(401, 'TOKEN_REVOKED');
    await settle();
    expect(state.resumeCalls).toBe(1);
    expect(state.cleared).toBe(0);
  });
  it('a refused resume ends the site session once', async () => {
    state.key = 'A'.repeat(43);
    state.resumed = false;
    const { noteApiAnswer } = await import('../src/lib/auth/session-ended');
    noteApiAnswer(401, 'SESSION_ENDED');
    await settle();
    expect(state.resumeCalls).toBe(1);
    expect(state.cleared).toBe(1);
  });
  it('a resume that could not reach the server keeps the site session (bug 2026-11-29)', async () => {
    state.key = 'A'.repeat(43);
    state.resumed = false;
    state.offline = true;
    const { noteApiAnswer } = await import('../src/lib/auth/session-ended');
    noteApiAnswer(401, 'TOKEN_REVOKED');
    await settle();
    expect(state.resumeCalls).toBe(1);
    expect(state.cleared).toBe(0);
  });
  it('without a key it ends at once and never calls resume', async () => {
    const { noteApiAnswer } = await import('../src/lib/auth/session-ended');
    noteApiAnswer(401, 'TOKEN_REVOKED');
    await settle();
    expect(state.resumeCalls).toBe(0);
    expect(state.cleared).toBe(1);
  });
});
