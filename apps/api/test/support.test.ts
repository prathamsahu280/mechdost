/**
 * Support API (spec 09): own requests only (404 otherwise), staff inbox needs verified staff with ticket
 * permissions, replies/notes/status go through the API with strict bodies.
 */
import { describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import { bearer, buildApp, type ErrorJson } from './helpers';

async function person(
  ctx: Awaited<ReturnType<typeof buildApp>>,
  n: string,
  role: 'support_agent' | 'marketing' | null,
  verified = true,
) {
  const phone = `+9198555555${n}`;
  const email = `sp-${n}@example.com`;
  const token = ctx.verifier.add(`token-support-00000${n}`, {
    firebaseUid: `sp-${n}`,
    phone,
    email,
    emailVerified: verified,
  });
  const user = await ensureUser(ctx.db, { firebaseUid: `sp-${n}`, phone, email, emailVerified: verified });
  if (role) await grantRole(ctx.db, { userId: user.id, role, grantedBy: null });
  return { ...bearer(token), 'content-type': 'application/json' };
}

describe('support API: redo under the labour promise', () => {
  it('needs a service job code, never accepts a malformed one, and refuses a job that is not yours (404)', async () => {
    const ctx = await buildApp();
    const asha = await person(ctx, '11', null);
    const send = (body: unknown) =>
      ctx.app.request('/v1/support/tickets', { method: 'POST', headers: asha, body: JSON.stringify(body) });
    const text = 'The brake still rubs after the service.';
    const missing = await send({ kind: 'labour_redo', body: text });
    expect(missing.status).toBe(422);
    expect(((await missing.json()) as ErrorJson).error.code).toBe('SERVICE_CODE_REQUIRED');
    expect((await send({ kind: 'labour_redo', serviceCode: 'nope', body: text })).status).toBe(400);
    // a well-formed code that is not on this customer's account is "not found", never "forbidden"
    expect((await send({ kind: 'labour_redo', serviceCode: 'SR-RPR-2026-AAAAAA', body: text })).status).toBe(
      404,
    );
  });
});

describe('support API: roadside bill questions have one door (Q-AUDIT-1 item 6, security review)', () => {
  it('the generic ticket route refuses rsa_bill_dispute, even with a code, so the per-city switch cannot be bypassed', async () => {
    const ctx = await buildApp();
    const asha = await person(ctx, '12', null);
    const send = (body: unknown) =>
      ctx.app.request('/v1/support/tickets', { method: 'POST', headers: asha, body: JSON.stringify(body) });
    const text = 'The towing line on the bill looks too high.';
    const res = await send({ kind: 'rsa_bill_dispute', body: text });
    expect(res.status).toBe(422);
    expect(((await res.json()) as ErrorJson).error.code).toBe('USE_ROADSIDE_DISPUTE');
    // a code cannot be smuggled in either: the body is strict
    expect(
      (await send({ kind: 'rsa_bill_dispute', body: text, rsaCode: 'RSA-RPR-2026-AAAAAA' })).status,
    ).toBe(400);
    // the dispute switch, ownership (foreign code is 404) and the happy path live in roadside.test.ts (/roadside/requests/:code/dispute)
  });
});

describe('support API', () => {
  it('an illegal status move is a 409 with a stable code, not a 500 (review B5)', async () => {
    const ctx = await buildApp();
    const customer = await person(ctx, '07', null);
    const agent = await person(ctx, '08', 'support_agent');
    const { code } = (await (
      await ctx.app.request('/v1/support/tickets', {
        method: 'POST',
        headers: customer,
        body: JSON.stringify({ kind: 'order_issue', body: 'Part arrived broken.' }),
      })
    ).json()) as { code: string };
    const { version } = (await (
      await ctx.app.request(`/v1/admin/support/tickets/${code}`, { headers: agent })
    ).json()) as { version: number };
    const res = await ctx.app.request(`/v1/admin/support/tickets/${code}/status`, {
      method: 'POST',
      headers: agent,
      body: JSON.stringify({ to: 'closed', version }),
    });
    expect(res.status).toBe(409);
    expect(((await res.json()) as ErrorJson).error.code).toBe('ILLEGAL_TRANSITION');
  });

  it('a customer raises, reads and answers their own request; others get 404', async () => {
    const ctx = await buildApp();
    const asha = await person(ctx, '01', null);
    const ravi = await person(ctx, '02', null);
    const created = await ctx.app.request('/v1/support/tickets', {
      method: 'POST',
      headers: asha,
      body: JSON.stringify({ kind: 'fitment', body: 'Will XLTZ4A fit my Activa 6G?' }),
    });
    expect(created.status).toBe(201);
    const { code } = (await created.json()) as { code: string };
    expect(code).toMatch(/^REQ-RPR-/);

    const mine = (await (await ctx.app.request(`/v1/support/tickets/${code}`, { headers: asha })).json()) as {
      status: string;
      messages: { body: string }[];
    };
    expect(mine).toMatchObject({ status: 'open', messages: [{ body: 'Will XLTZ4A fit my Activa 6G?' }] });
    expect((await ctx.app.request(`/v1/support/tickets/${code}`, { headers: ravi })).status).toBe(404);
    expect((await ctx.app.request('/v1/support/tickets')).status).toBe(401);

    const mass = await ctx.app.request('/v1/support/tickets', {
      method: 'POST',
      headers: asha,
      body: JSON.stringify({ kind: 'other', body: 'x', status: 'resolved' }),
    });
    expect(mass.status).toBe(400); // strict body: no mass assignment
  });

  it('the inbox is for verified staff with ticket permissions; replies and status go through it', async () => {
    const ctx = await buildApp();
    const customer = await person(ctx, '03', null);
    const agent = await person(ctx, '04', 'support_agent');
    const marketing = await person(ctx, '05', 'marketing');
    const unverified = await person(ctx, '06', 'support_agent', false);
    const { code } = (await (
      await ctx.app.request('/v1/support/tickets', {
        method: 'POST',
        headers: customer,
        body: JSON.stringify({ kind: 'order_issue', body: 'Wrong part delivered.' }),
      })
    ).json()) as { code: string };

    expect((await ctx.app.request('/v1/admin/support/tickets', { headers: customer })).status).toBe(403);
    expect((await ctx.app.request('/v1/admin/support/tickets', { headers: marketing })).status).toBe(403);
    const blocked = await ctx.app.request('/v1/admin/support/tickets', { headers: unverified });
    expect(((await blocked.json()) as ErrorJson).error.code).toBe('VERIFICATION_REQUIRED');

    const list = (await (await ctx.app.request('/v1/admin/support/tickets', { headers: agent })).json()) as {
      tickets: { code: string; acknowledged: boolean }[];
    };
    expect(list.tickets.find((x) => x.code === code)).toMatchObject({ acknowledged: false });

    const note = await ctx.app.request(`/v1/admin/support/tickets/${code}/messages`, {
      method: 'POST',
      headers: agent,
      body: JSON.stringify({ body: 'Ask the shop for the invoice.', internal: true }),
    });
    expect(await note.json()).toEqual({ status: 'open' });
    const answer = await ctx.app.request(`/v1/admin/support/tickets/${code}/messages`, {
      method: 'POST',
      headers: agent,
      body: JSON.stringify({ body: 'We will replace it. Please keep the box.', internal: false }),
    });
    expect(await answer.json()).toEqual({ status: 'awaiting_customer' });

    // The customer never sees the internal note.
    const seen = (await (
      await ctx.app.request(`/v1/support/tickets/${code}`, { headers: customer })
    ).json()) as {
      messages: { body: string }[];
    };
    expect(seen.messages.map((m) => m.body)).not.toContain('Ask the shop for the invoice.');

    const full = (await (
      await ctx.app.request(`/v1/admin/support/tickets/${code}`, { headers: agent })
    ).json()) as {
      version: number;
    };
    const resolve = await ctx.app.request(`/v1/admin/support/tickets/${code}/status`, {
      method: 'POST',
      headers: agent,
      body: JSON.stringify({ to: 'resolved', version: full.version }),
    });
    expect(resolve.status).toBe(200);
    const stale = await ctx.app.request(`/v1/admin/support/tickets/${code}/status`, {
      method: 'POST',
      headers: agent,
      body: JSON.stringify({ to: 'closed', version: full.version }),
    });
    expect(stale.status).toBe(409);
  });
});
