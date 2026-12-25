/**
 * No test of the API reaches the world (2026-12-25: a webhook test drove its reply through the real `fetch`, and every run knocked at Meta;
 * nobody saw it, because a failed reply is only logged). Every connection of Node goes through `Socket.connect`, `fetch` and `https`
 * included, so this is the one place. A connection to another machine fails at once, before its name is looked up, and the file that tried
 * it is red: hand the code a stand-in (`fetchImpl`, `vi.stubGlobal('fetch', …)`). Code that brings its own `lookup` (the link preview pins
 * the address it checked) is judged by the address, not by the name.
 */
import net from 'node:net';
import { afterAll, expect } from 'vitest';

const HOME = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0', '::']);
/** Every host a test tried; its own test reads and empties it. */
export const tried: string[] = [];

interface Target {
  host?: string | null;
  path?: string | null;
  lookup?: net.LookupFunction;
}
/** `connect(options)`, `connect(port, host)`, `connect(path)`, and the list `[options, callback]` Node hands on inside itself. */
function targetOf(args: readonly unknown[]): Target {
  const first: unknown = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
  if (typeof first === 'object' && first !== null) return first;
  if (typeof first === 'string' && Number.isNaN(Number(first))) return { path: first };
  return { host: typeof args[1] === 'string' ? args[1] : 'localhost' };
}

const refusal = (host: string) => {
  tried.push(host);
  return new Error(`A test tried to reach ${host}: see test/no-network.ts`);
};
/** The caller's own answer to "where is this name?", let through only when it is this machine. */
const homeOnly =
  (lookup: net.LookupFunction): net.LookupFunction =>
  (name, options, done) => {
    lookup(name, options, (err, address, family) => {
      const found = Array.isArray(address) ? address.map((a) => a.address) : [address];
      if (err || found.every((a) => HOME.has(a))) done(err, address, family);
      else done(refusal(`${name} (${found.join(', ')})`), address, family);
    });
  };

type Connect = (this: net.Socket, ...args: unknown[]) => net.Socket;
const proto = net.Socket.prototype as unknown as { connect: Connect };
const connect = proto.connect;
proto.connect = function (this: net.Socket, ...args: unknown[]) {
  const target = targetOf(args);
  const host = target.host ?? 'localhost';
  // A pipe or a Unix socket has a path and stays on this machine.
  if (target.path || HOME.has(host)) return connect.apply(this, args);
  // An address is never looked up, so its `lookup` would not be asked.
  if (target.lookup && net.isIP(host) === 0) {
    target.lookup = homeOnly(target.lookup);
    return connect.apply(this, args);
  }
  const error = refusal(host);
  process.nextTick(() => this.destroy(error));
  return this;
};

afterAll(() => {
  expect([...new Set(tried)], 'hosts this test file tried to reach').toEqual([]);
});
