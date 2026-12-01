import { Reader, type CityResponse } from 'maxmind';

/**
 * Builds a compact, India-only copy of the DB-IP City Lite database (RAM decision 2026-12-01). The `maxmind` reader
 * loads the whole file into memory (~121 MB for the world file); the copy keeps only the networks whose country is
 * IN and only the three fields `placeOf` reads (country code, state, city in English), a few MB. The input is walked
 * with the public `Reader` API plus the documented MMDB search-tree layout; the output is plain MMDB (ipVersion 6,
 * 24-bit records) that the same reader opens. DB-IP's CC BY 4.0 attribution still applies to the derived file.
 */

export interface Slim {
  country: { iso_code: string };
  subdivisions?: { names: { en: string } }[];
  city?: { names: { en: string } };
}

const SEPARATOR = Buffer.alloc(16);
const METADATA_MARKER = Buffer.from('\xAB\xCD\xEFMaxMind.com', 'latin1');

function slim(record: CityResponse): Slim | null {
  if (record.country?.iso_code !== 'IN') return null;
  const region = record.subdivisions?.[0]?.names.en;
  const city = record.city?.names.en;
  return {
    country: { iso_code: 'IN' },
    ...(region ? { subdivisions: [{ names: { en: region } }] } : {}),
    ...(city ? { city: { names: { en: city } } } : {}),
  };
}

// ---- reading the source tree -------------------------------------------------------------------------------------

interface TreeInfo {
  buf: Buffer;
  nodeCount: number;
  recordSize: number;
}

function readNode(t: TreeInfo, node: number): [number, number] {
  const { buf, recordSize } = t;
  if (recordSize === 24) {
    const o = node * 6;
    return [buf.readUIntBE(o, 3), buf.readUIntBE(o + 3, 3)];
  }
  if (recordSize === 28) {
    const o = node * 7;
    const mid = buf.readUInt8(o + 3);
    return [((mid & 0xf0) << 20) | buf.readUIntBE(o, 3), ((mid & 0x0f) << 24) | buf.readUIntBE(o + 4, 3)];
  }
  const o = node * 8;
  return [buf.readUInt32BE(o), buf.readUInt32BE(o + 4)];
}

const hex16 = (bits: number[]): string => {
  const groups: string[] = [];
  for (let g = 0; g < 8; g++) {
    let v = 0;
    for (let b = 0; b < 16; b++) v = (v << 1) | (bits[g * 16 + b] ?? 0);
    groups.push(v.toString(16));
  }
  return groups.join(':');
};

/** Every (128-bit prefix, India record) pair in the source database. */
export function indiaNetworks(source: Buffer): { bits: number[]; record: Slim }[] {
  const reader = new Reader<CityResponse>(source);
  const { nodeCount, recordSize, ipVersion } = reader.metadata;
  if (ipVersion !== 6) throw new Error('mmdb_india: expected an IPv6 database');
  const tree: TreeInfo = { buf: source, nodeCount, recordSize };
  const visited = new Uint8Array(nodeCount);
  const byPointer = new Map<number, Slim | null>();
  const out: { bits: number[]; record: Slim }[] = [];
  const bits: number[] = [];

  const walk = (node: number): void => {
    if (visited[node] === 1) return; // IPv4-mapped / 6to4 aliases point back into the ::/96 subtree
    visited[node] = 1;
    const sides = readNode(tree, node);
    for (let side = 0; side < 2; side++) {
      const value = sides[side] ?? nodeCount;
      bits.push(side);
      if (value < nodeCount) walk(value);
      else if (value > nodeCount) {
        let record = byPointer.get(value);
        if (record === undefined) {
          record = slim(reader.get(hex16(bits)) ?? {});
          byPointer.set(value, record);
        }
        if (record) out.push({ bits: [...bits], record });
      }
      bits.pop();
    }
  };
  walk(0);
  return out;
}

// ---- writing the compact tree ------------------------------------------------------------------------------------

type Value = string | number | Value[] | { [k: string]: Value };

const ctrl = (type: number, size: number): Buffer => {
  const t = type <= 7 ? type << 5 : 0;
  const ext = type > 7 ? Buffer.from([type - 7]) : Buffer.alloc(0);
  let head: Buffer;
  if (size < 29) head = Buffer.from([t | size]);
  else if (size < 285) head = Buffer.from([t | 29, size - 29]);
  else head = Buffer.from([t | 30, (size - 285) >> 8, (size - 285) & 0xff]);
  return Buffer.concat([head.subarray(0, 1), ext, head.subarray(1)]);
};

function encode(v: Value): Buffer {
  if (typeof v === 'string') {
    const s = Buffer.from(v, 'utf8');
    return Buffer.concat([ctrl(2, s.length), s]);
  }
  if (typeof v === 'number') {
    const type = v <= 0xffff ? 5 : 6;
    const bytes: number[] = [];
    for (let n = v; n > 0; n = Math.floor(n / 256)) bytes.unshift(n % 256);
    return Buffer.concat([ctrl(type, bytes.length), Buffer.from(bytes)]);
  }
  if (Array.isArray(v)) return Buffer.concat([ctrl(11, v.length), ...v.map(encode)]);
  const entries = Object.entries(v);
  return Buffer.concat([ctrl(7, entries.length), ...entries.flatMap(([k, x]) => [encode(k), encode(x)])]);
}

interface TrieNode {
  kids: [TrieNode | number | null, TrieNode | number | null]; // number = data index
}

/** Writes the networks as an IPv6 MMDB with 24-bit records. */
export function writeIndiaDb(nets: { bits: number[]; record: Slim }[], buildEpoch: number): Buffer {
  const root: TrieNode = { kids: [null, null] };
  const dataIndex = new Map<string, number>();
  const records: Slim[] = [];
  for (const { bits, record } of nets) {
    const key = JSON.stringify(record);
    let idx = dataIndex.get(key);
    if (idx === undefined) {
      idx = records.length;
      dataIndex.set(key, idx);
      records.push(record);
    }
    let node = root;
    for (let i = 0; i < bits.length - 1; i++) {
      const b = bits[i] === 1 ? 1 : 0;
      let next = node.kids[b];
      if (next === null || typeof next === 'number') {
        next = { kids: [null, null] };
        node.kids[b] = next;
      }
      node = next;
    }
    node.kids[bits[bits.length - 1] === 1 ? 1 : 0] = idx;
  }

  // Number the nodes breadth-first; node 0 is the root.
  const order: TrieNode[] = [root];
  const ids = new Map<TrieNode, number>([[root, 0]]);
  // for-of over a growing array visits the nodes appended while iterating (breadth-first).
  for (const parent of order) {
    for (const kid of parent.kids) {
      if (kid && typeof kid !== 'number') {
        ids.set(kid, order.length);
        order.push(kid);
      }
    }
  }
  const nodeCount = order.length;
  if (nodeCount + 16 + 4_000_000 >= 1 << 24) throw new Error('mmdb_india: too many nodes for 24-bit records');

  const encoded = records.map((r) => encode(r as unknown as Value));
  const offsets: number[] = [];
  let offset = 0;
  for (const e of encoded) {
    offsets.push(offset);
    offset += e.length;
  }

  const record = (kid: TrieNode | number | null | undefined): number => {
    if (kid === null || kid === undefined) return nodeCount;
    if (typeof kid === 'number') return nodeCount + 16 + (offsets[kid] ?? 0);
    return ids.get(kid) ?? nodeCount;
  };
  const tree = Buffer.alloc(nodeCount * 6);
  order.forEach((n, i) => {
    tree.writeUIntBE(record(n.kids[0]), i * 6, 3);
    tree.writeUIntBE(record(n.kids[1]), i * 6 + 3, 3);
  });

  const meta = encode({
    binary_format_major_version: 2,
    binary_format_minor_version: 0,
    build_epoch: buildEpoch,
    database_type: 'DBIP-City-Lite-India',
    description: { en: 'DB-IP City Lite, India only (CC BY 4.0, https://db-ip.com)' },
    ip_version: 6,
    languages: ['en'],
    node_count: nodeCount,
    record_size: 24,
  });
  return Buffer.concat([tree, SEPARATOR, ...encoded, METADATA_MARKER, meta]);
}

/** World city database in, India-only database out. */
export function buildIndiaDb(source: Buffer): Buffer {
  const reader = new Reader<CityResponse>(source);
  return writeIndiaDb(indiaNetworks(source), Math.floor(reader.metadata.buildEpoch.getTime() / 1000));
}
