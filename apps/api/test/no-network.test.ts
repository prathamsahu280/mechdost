/** The lock on the network (`no-network.ts`): what knocks at another machine fails and is written down, what talks to itself works. */
import http, { createServer } from 'node:http';
import https from 'node:https';
import type { AddressInfo, LookupFunction } from 'node:net';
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

  it('a name with a lookup of its own is judged by the address', async () => {
    const server = createServer((req, res) => res.end(req.headers.host));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    const ask = (address: string, host = 'pinned.invalid') =>
      new Promise<string>((done, fail) => {
        const lookup: LookupFunction = (_, options, answer) => {
          if (options.all) answer(null, [{ address, family: 4 }]);
          else answer(null, address, 4);
        };
        http
          // A connection of its own each time: a kept one would answer for the next address.
          .get({ host, port, lookup, agent: false }, (res) => {
            res.setEncoding('utf8').on('data', done);
          })
          .on('error', fail);
      });
    expect(await ask('127.0.0.1')).toBe(`pinned.invalid:${String(port)}`);
    expect(tried).toEqual([]);
    await expect(ask('192.0.2.7')).rejects.toThrow('192.0.2.7');
    // An address is not looked up: a lookup that promises "home" opens no door.
    await expect(ask('127.0.0.1', '192.0.2.8')).rejects.toThrow('192.0.2.8');
    expect(tried).toEqual(['pinned.invalid (192.0.2.7)', '192.0.2.8']);
    await new Promise((done) => server.close(done));
  });
});
