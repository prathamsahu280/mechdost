/**
 * Admin → AI usage & cost and Admin → Chatbot (founder 2026-12-01): permissions (finance and super admin read the
 * cost; only the super admin manages the chatbot; customers 403, strangers 401), the shared meter writing one row per
 * call, today/week/month totals per feature, FAQ edits (compare-and-set, audited) and suggestion decisions.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole, insertAiUsage, insertSuggestion } from '@mechdost/db/repo';
import type { AiUsageView } from '@mechdost/shared/ai-usage';
import type { AdminChatbotView, FaqEntryInput } from '@mechdost/shared/assistant';
import { createAiMeter } from '../src/ai-usage/meter';
import { bearer, buildApp } from './helpers';

const ENTRY: FaqEntryInput = {
  topic: 'support',
  phrasings: {
    en: ['what are your support hours'],
    hi: ['सहायता का समय क्या है'],
    hinglish: ['support kab milta hai'],
  },
  answer: {
    en: 'Write to us any time on WhatsApp.',
    hi: 'WhatsApp पर कभी भी लिखें।',
    hinglish: 'WhatsApp par kabhi bhi likhein.',
  },
  link: null,
  active: true,
};

describe('/v1/admin/ai-usage and /v1/admin/assistant', () => {
  let ctx: Awaited<ReturnType<typeof buildApp>>;
  async function person(n: string, role: 'super_admin' | 'finance' | 'ops_manager' | null) {
    const phone = `+9198555555${n}`;
    const token = ctx.verifier.add(`token-aiadmin-000000${n}`, {
      firebaseUid: `aiadm-${n}`,
      phone,
      email: `aiadm-${n}@example.com`,
      emailVerified: true,
    });
    const user = await ensureUser(ctx.db, {
      firebaseUid: `aiadm-${n}`,
      phone,
      email: `aiadm-${n}@example.com`,
      emailVerified: true,
    });
    if (role)
      await grantRole(ctx.db, { userId: user.id, role, cityId: null, grantedBy: null }).catch(
        () => undefined,
      );
    return bearer(token);
  }

  beforeAll(async () => {
    ctx = await buildApp();
  }, 240_000);

  it('the meter writes one row per call (no user, no text) and the view totals it per feature', async () => {
    const { meter, writer } = createAiMeter(ctx.db);
    const cost = meter('assistant', 'claude-haiku-5-5', {
      input_tokens: 1_000,
      output_tokens: 200,
      cache_read_input_tokens: 2_000,
      cache_creation_input_tokens: 0,
    });
    // 1,000 × 900 + 200 × 4,500 + 2,000 × 90 micro-paise.
    expect(cost).toBe(1_980_000);
    meter('garage_ai', 'claude-haiku-5-5', { input_tokens: 500, output_tokens: 100 });
    await writer.flush();
    await insertAiUsage(ctx.db, [
      {
        feature: 'ustaad_correction',
        model: 'claude-haiku-5-5',
        inputTokens: 100,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 10,
        costMicroPaise: 2_000_000_000,
        createdAt: new Date(Date.now() - 40 * 86_400_000),
      },
    ]);
    const res = await ctx.app.request('/v1/admin/ai-usage', { headers: await person('01', 'finance') });
    expect(res.status).toBe(200);
    const view = (await res.json()) as AiUsageView;
    const today = view.today.byFeature.find((f) => f.feature === 'assistant');
    expect(today?.calls).toBeGreaterThanOrEqual(1);
    expect(view.month.total.costPaise).toBeGreaterThanOrEqual(view.today.total.costPaise);
    // The 40-day-old row is in neither today nor this month, and not in the 31-day chart.
    expect(view.month.byFeature.find((f) => f.feature === 'ustaad_correction')).toBeUndefined();
    expect(view.daily).toHaveLength(31);
    expect(view.caps.assistantDailyCostCapPaise).toBe(30_000);
    expect(JSON.stringify(view)).not.toMatch(/userId|phone|email/u);
  });

  it('cost: finance and super admin 200; ops 403; customers 403; strangers 401', async () => {
    const get = async (h?: Record<string, string>) =>
      (await ctx.app.request('/v1/admin/ai-usage', h ? { headers: h } : {})).status;
    expect(await get(await person('02', 'super_admin'))).toBe(200);
    expect(await get(await person('03', 'ops_manager'))).toBe(403);
    expect(await get(await person('04', null))).toBe(403);
    expect(await get()).toBe(401);
  });

  it('chatbot: only the super admin; FAQ create + edit (stale version 409) + suggestion dismiss', async () => {
    expect(
      (await ctx.app.request('/v1/admin/assistant', { headers: await person('05', 'finance') })).status,
    ).toBe(403);
    const admin = await person('06', 'super_admin');
    const json = { ...admin, 'Content-Type': 'application/json' };
    const created = await ctx.app.request('/v1/admin/assistant/faqs', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ kind: 'faq', entry: ENTRY }),
    });
    expect(created.status).toBe(200);
    const { id, version } = (await created.json()) as { id: string; version: number };
    const save = (v: number) =>
      ctx.app.request(`/v1/admin/assistant/faqs/${id}`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ entry: { ...ENTRY, active: false }, expectedVersion: v }),
      });
    expect((await save(version)).status).toBe(200);
    expect((await save(version)).status).toBe(409);
    const bad = await ctx.app.request('/v1/admin/assistant/faqs', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        kind: 'faq',
        entry: { ...ENTRY, link: { href: 'https://evil.test', label: ENTRY.answer } },
      }),
    });
    expect(bad.status).toBe(400);

    const sid = await insertSuggestion(ctx.db, {
      clusterKey: `admin-test-${String(Date.now())}`,
      canonicalQuestion: 'do you open on sunday',
      variants: { en: ['do you open on sunday'], hi: [], hinglish: [] },
      answer: { en: 'Yes.', hi: 'हाँ।', hinglish: 'Haan.' },
      answerSource: 'model_common',
      occurrences: 6,
      avgCostMicroPaise: 10_000,
      consistent: true,
      downVotes: 0,
    });
    const view = (await (
      await ctx.app.request('/v1/admin/assistant', { headers: admin })
    ).json()) as AdminChatbotView;
    expect(view.suggestions.some((s) => s.id === sid)).toBe(true);
    expect(view.faqs.some((f) => f.id === id && !f.active && f.adminEdited)).toBe(true);
    const dismiss = (v: number) =>
      ctx.app.request(`/v1/admin/assistant/suggestions/${sid ?? ''}/dismiss`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ expectedVersion: v }),
      });
    expect((await dismiss(1)).status).toBe(200);
    expect((await dismiss(1)).status).toBe(409);
  });
});
