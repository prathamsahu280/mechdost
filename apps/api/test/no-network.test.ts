/** The lock on the network (`no-network.ts`): what knocks at another machine fails and is written down, what talks to itself works. */
import { createServer } from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { tried } from './no-network';

describe('no test reaches the world', () => {
  // Only here: every other file is red when the list is not empty at its end.
  afterEach(() => {
    tried.length = 0;
  });

  it('a server of our own on this machine is reached', async () => {
    const server = createServer((_, res) => res.end('here'));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    expect(await (await fetch(`http://127.0.0.1:${String(port)}/`)).text()).toBe('here');
    expect(tried).toEqual([]);
    await new Promise((done) => server.close(done));
  });

  it('fetch and https to another host fail at once and are written down', async () => {
    await expect(fetch('https://fetch.invalid/')).rejects.toThrow();
    const error = await new Promise<Error>((done) => https.get('https://https.invalid/').on('error', done));
    expect(error.message).toContain('https.invalid');
    // An address without a name, too: nothing has to be looked up for it.
    await expect(fetch('http://192.0.2.1/')).rejects.toThrow();
    expect([...new Set(tried)].sort()).toEqual(['192.0.2.1', 'fetch.invalid', 'https.invalid']);
  });
});
