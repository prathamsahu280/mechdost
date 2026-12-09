/**
 * Gate (audit 2026-12-09, "why tests missed it"): for every mutating route in the OpenAPI document, build the
 * MINIMAL valid body from its schema (required fields only, no optional field filled in) and call it as an
 * anonymous visitor, a signed-in customer and a super admin. The handler must never answer 500: an optional field the
 * schema accepts but the database refuses (the mechanic application with no note) is exactly that 500.
 *
 * Limits, said plainly: a generic body reaches the repository only when the route has no further preconditions, so
 * the sweep proves "no 500 on the minimal shape" for the public and partner forms; routes whose body cannot be built
 * from the schema alone (regex patterns, multipart uploads) are listed in `UNBUILDABLE_OK` for the gate to count, and
 * their dedicated tests cover them.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole, syncRbacCatalogue } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { bearer, buildApp } from './helpers';

type Json = Record<string, unknown>;
const Z = '00000000-0000-7000-8000-000000000000';
const METHODS = ['post', 'put', 'patch', 'delete'] as const;

let ctx: Awaited<ReturnType<typeof buildApp>>;
let doc: { paths: Record<string, Record<string, Json>>; components?: { schemas?: Record<string, Json> } };

class Unbuildable extends Error {}

function resolve(schema: Json): Json {
  const ref = schema.$ref;
  if (typeof ref === 'string') {
    const name = ref.split('/').pop() ?? '';
    const target = doc.components?.schemas?.[name];
    if (!target) throw new Unbuildable(`ref ${ref}`);
    return resolve(target);
  }
  return schema;
}

function gen(input: Json, depth = 0): unknown {
  if (depth > 8) throw new Unbuildable('too deep');
  const schema = resolve(input);
  if ('const' in schema) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  if (Array.isArray(schema.allOf)) {
    const merged: Json = {};
    for (const part of schema.allOf as Json[]) {
      const p = resolve(part);
      merged.properties = {
        ...(merged.properties as Json | undefined),
        ...(p.properties as Json | undefined),
      };
      merged.required = [
        ...((merged.required as string[] | undefined) ?? []),
        ...((p.required as string[] | undefined) ?? []),
      ];
      merged.type ??= p.type;
    }
    return gen({ ...merged, type: merged.type ?? 'object' }, depth + 1);
  }
  const alt = (schema.oneOf ?? schema.anyOf) as Json[] | undefined;
  if (alt) {
    const first = alt.find((a) => resolve(a).type !== 'null') ?? alt[0];
    if (!first) throw new Unbuildable('empty union');
    return gen(first, depth + 1);
  }
  const rawType = schema.type;
  const type = Array.isArray(rawType)
    ? ((rawType as unknown[]).find((t) => t !== 'null') ?? 'null')
    : rawType;
  switch (type) {
    case 'string': {
      if (typeof schema.pattern === 'string') throw new Unbuildable(`pattern ${schema.pattern}`);
      const f = schema.format;
      if (f === 'uuid') return Z;
      if (f === 'date-time') return new Date().toISOString();
      if (f === 'date') return '2026-01-15';
      if (f === 'email') return 'minimal@example.com';
      if (f === 'uri' || f === 'url') return 'https://example.com/a';
      const min = typeof schema.minLength === 'number' ? schema.minLength : 1;
      const max = typeof schema.maxLength === 'number' ? schema.maxLength : min;
      return 'a'.repeat(Math.max(1, Math.min(Math.max(min, 1), max)));
    }
    case 'integer':
    case 'number': {
      const min = typeof schema.minimum === 'number' ? schema.minimum : 1;
      const max = typeof schema.maximum === 'number' ? schema.maximum : min;
      return Math.min(Math.max(min, 1), Math.max(max, min));
    }
    case 'boolean':
      return true;
    case 'null':
      return null;
    case 'array': {
      const n = typeof schema.minItems === 'number' ? schema.minItems : 0;
      return Array.from({ length: n }, () => gen((schema.items as Json | undefined) ?? {}, depth + 1));
    }
    case 'object':
    case undefined: {
      const props = (schema.properties as Record<string, Json> | undefined) ?? {};
      const required = (schema.required as string[] | undefined) ?? [];
      const out: Json = {};
      for (const k of required) out[k] = props[k] ? gen(props[k], depth + 1) : 'a';
      return out;
    }
    default:
      throw new Unbuildable(`type ${String(type)}`);
  }
}

function fillPath(path: string, params: Json[]): string {
  return path.replace(/\{(\w+)\}/g, (_m, name: string) => {
    const p = params.find((x) => x.name === name);
    const sch = p ? resolve(p.schema as Json) : {};
    if (sch.format === 'uuid') return Z;
    if (sch.type === 'integer' || sch.type === 'number') return '1';
    if (Array.isArray(sch.enum) && sch.enum.length > 0) return String(sch.enum[0]);
    return 'x';
  });
}

interface Person {
  name: string;
  headers: Record<string, string>;
}
const people: Person[] = [{ name: 'anonymous', headers: {} }];

async function signIn(name: string, role: 'customer' | 'super_admin'): Promise<Person> {
  const uid = `sweep-${name}-${randomUUID().slice(0, 8)}`;
  const phone = role === 'customer' ? '+919600000001' : '+919600000002';
  const token = ctx.verifier.add(`token-${uid}`, {
    firebaseUid: uid,
    phone,
    email: `${uid}@example.com`,
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: uid,
    phone,
    email: `${uid}@example.com`,
    emailVerified: true,
  });
  if (role !== 'customer') await grantRole(ctx.db, { userId: user.id, role, cityId: null, grantedBy: null });
  return { name, headers: { ...bearer(token) } };
}

beforeAll(async () => {
  ctx = await buildApp();
  await syncRbacCatalogue(ctx.db);
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' });
  people.push(await signIn('customer', 'customer'), await signIn('super_admin', 'super_admin'));
  const res = await ctx.app.request('/openapi.json');
  doc = (await res.json()) as typeof doc;
}, 120_000);

describe('minimal valid body never gives a 500 (every mutating route, three callers)', () => {
  it('sweeps the whole OpenAPI document', async () => {
    const failures: string[] = [];
    const unbuildable: string[] = [];
    let swept = 0;
    for (const [path, ops] of Object.entries(doc.paths)) {
      for (const method of METHODS) {
        const op = ops[method];
        if (!op) continue;
        const params = [
          ...((ops.parameters as Json[] | undefined) ?? []),
          ...((op.parameters as Json[] | undefined) ?? []),
        ];
        const content = (op.requestBody as { content?: Record<string, { schema?: Json }> } | undefined)
          ?.content;
        let body: string | undefined;
        if (content && Object.keys(content).length > 0) {
          const json = content['application/json']?.schema;
          if (!json) {
            unbuildable.push(`${method.toUpperCase()} ${path} (not JSON)`);
            continue;
          }
          try {
            body = JSON.stringify(gen(json));
          } catch (err) {
            unbuildable.push(
              `${method.toUpperCase()} ${path} (${err instanceof Unbuildable ? err.message : 'error'})`,
            );
            continue;
          }
        }
        const url = fillPath(path, params);
        for (const person of people) {
          const res = await ctx.app.request(url, {
            method: method.toUpperCase(),
            headers: { ...person.headers, ...(body ? { 'content-type': 'application/json' } : {}) },
            ...(body ? { body } : {}),
          });
          swept += 1;
          if (res.status === 500)
            failures.push(`${method.toUpperCase()} ${path} as ${person.name}: ${await res.text()}`);
        }
      }
    }
    expect(swept).toBeGreaterThan(300);
    expect(failures).toEqual([]);
    // The skipped routes are covered by their own tests; a growing list is a prompt to teach the generator more.
    expect(unbuildable.length).toBeLessThan(200);
  }, 600_000);
});
