/**
 * Live findings 2026-12-16 (lead, POST /v1/assistant/messages): the model must never talk about tools, checks or its own
 * earlier replies; a delivery question asked together with a product still gets that PIN's real answer; the website chat
 * gets the same "no flat denial" flow as WhatsApp for a part nobody matched. The model is always a fake.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createAssistantRuntime } from '../src/assistant/runtime';
import type { AssistantModel, ModelReply } from '../src/assistant/provider';
import type { AssistantData } from '../src/assistant/tools';
import type { AiMeter } from '../src/ai-usage/meter';
import { buildSystemPrompt } from '../src/assistant/knowledge';
import { ensureUser, getCompany, saveCompany } from '@mechdost/db/repo';
import { bearer, buildApp, testDb } from './helpers';

type Step = { text: string } | { tool: string; input?: unknown };

class FakeModel implements AssistantModel {
  readonly model = 'claude-haiku-5-5';
  readonly calls: Parameters<AssistantModel['create']>[0][] = [];
  constructor(private readonly script: Step[]) {}
  create(p: Parameters<AssistantModel['create']>[0]): Promise<ModelReply> {
    this.calls.push(p);
    const step = this.script[Math.min(this.calls.length - 1, this.script.length - 1)] ?? { text: 'ok' };
    const usage = {
      input_tokens: 600,
      output_tokens: 100,
      cache_read_input_tokens: 2500,
      cache_creation_input_tokens: 0,
    };
    if ('tool' in step) {
      const block = {
        type: 'tool_use' as const,
        id: `tu_${String(this.calls.length)}`,
        name: step.tool,
        input: step.input ?? {},
      };
      return Promise.resolve({
        model: this.model,
        stopReason: 'tool_use',
        blocks: [block],
        content: [block],
        usage,
      });
    }
    return Promise.resolve({
      model: this.model,
      stopReason: 'end_turn',
      blocks: [{ type: 'text', text: step.text }],
      content: [{ type: 'text', text: step.text }],
      usage,
    });
  }
}

const BATTERY = {
  name: 'Mileage 35Ah',
  brand: 'Exide',
  category: 'Batteries',
  priceRupees: 4200,
  mrpRupees: 4800,
  orderableNow: true,
  fitsVehicleTypes: ['2W'],
  spec: '12V 35Ah',
  slug: 'exide-mileage-35ah',
};

class FakeData implements AssistantData {
  constructor(private readonly hits: (typeof BATTERY)[]) {}
  searchProducts() {
    return Promise.resolve(this.hits);
  }
  findWorkshops() {
    return Promise.resolve([]);
  }
  myOrders() {
    return Promise.resolve([]);
  }
  myServiceRequests() {
    return Promise.resolve([]);
  }
  policy() {
    return Promise.resolve({ title: 'Returns', sections: [] });
  }
}

const meter: AiMeter = () => 1_000;

async function setup(script: Step[], hits: (typeof BATTERY)[] = [BATTERY]) {
  const model = new FakeModel(script);
  const runtime = createAssistantRuntime(await testDb(), { meter, concurrency: 8 });
  const { app, db, verifier } = await buildApp({
    assistant: model,
    assistantData: new FakeData(hits),
    aiMeter: meter,
    assistantRuntime: runtime,
  });
  return { app, model, db, verifier };
}
interface Answer {
  reply: string;
  handoff: boolean;
  kind: string;
  cards: { href: string }[];
  links: { id: string; href: string; label: string }[];
}
interface Msg {
  role: 'user' | 'assistant';
  text: string;
}
const post = (messages: Msg[], extra: Record<string, unknown> = {}) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ messages, ...extra }),
});
const ask = async (t: Awaited<ReturnType<typeof setup>>, messages: Msg[]) =>
  (await (await t.app.request('/v1/assistant/messages', post(messages))).json()) as Answer;

const INTERNAL = /\btool\b|not checked|unverified|earlier reply|context|instructions|as an ai/iu;

describe('live 2026-12-16: no talk about tools or earlier replies', () => {
  beforeAll(async () => {
    await testDb();
  }, 240_000);

  it('the system prompt forbids it, and a later turn is told earlier replies are verified', async () => {
    expect(buildSystemPrompt([])).toMatch(/never (?:mention|talk about)[^.]{0,80}tools/iu);
    const t = await setup([{ text: 'Exide Mileage 35Ah is available to order.' }]);
    await ask(t, [
      { role: 'user', text: 'pin 492001, delivery kab tak?' },
      { role: 'assistant', text: 'Hamari delivery chune hue Raipur PIN code mein 1 din mein hoti hai.' },
      { role: 'user', text: 'Exide battery for Activa' },
    ]);
    const sent = JSON.stringify(t.model.calls[0]?.messages);
    expect(sent).toMatch(/verified data/u);
  });

  it('the reported sentence is replaced cleanly', async () => {
    const t = await setup([
      {
        text: 'Exide Mileage 35Ah is available to order. Also, my earlier reply about 492001 was not checked with a tool, so please rely on the delivery time shown on the product page.',
      },
    ]);
    const body = await ask(t, [
      { role: 'user', text: 'pin 492001, delivery kab tak?' },
      { role: 'assistant', text: 'Hamari delivery chune hue Raipur PIN code mein 1 din mein hoti hai.' },
      { role: 'user', text: 'Exide battery for Activa' },
    ]);
    expect(body.reply).not.toMatch(INTERNAL);
    expect(body.reply).toContain('Exide Mileage 35Ah is available to order.');
  });
});

describe('live 2026-12-16: a delivery question together with a product gets that PIN answer', () => {
  it('Exide battery for Activa, deliver to 560001: the reply says what we do for 560001', async () => {
    const t = await setup([{ text: 'Exide Mileage 35Ah fits the Activa and is available to order.' }]);
    const body = await ask(t, [
      { role: 'user', text: 'pin 492001, delivery kab tak?' },
      { role: 'assistant', text: 'Hamari delivery chune hue Raipur PIN code mein 1 din mein hoti hai.' },
      { role: 'user', text: 'Exide battery for Activa, deliver to 560001?' },
    ]);
    expect(body.reply).toContain('560001');
    expect(body.reply).not.toContain('492001');
    expect(body.reply).toContain('Exide Mileage 35Ah');
  });

  it('when the model already answers for that PIN, it is not said twice', async () => {
    const t = await setup([
      { text: 'Exide Mileage 35Ah is available to order; for 560001 we ship by courier.' },
    ]);
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa, deliver to 560001?' }]);
    expect(body.reply.match(/560001/gu)).toHaveLength(1);
  });

  it('a product question without a delivery word gets no delivery sentence', async () => {
    const t = await setup([{ text: 'Exide Mileage 35Ah is available to order.' }]);
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa, my pin is 560001' }]);
    expect(body.reply).not.toMatch(/560001/u);
  });
});

describe('live 2026-12-16: the website chat has no flat denial for a part nobody matched', () => {
  it('"6203 bearing hai?" with nothing found: near matches, one question, the website link; never "nahi mila"', async () => {
    const t = await setup(
      [{ text: 'Hamare catalogue mein nahi mila. Aur kuch?' }, { text: 'Kaunsi gaadi ke liye chahiye?' }],
      [],
    );
    const body = await ask(t, [{ role: 'user', text: '6203 bearing hai?' }]);
    expect(body.reply).not.toMatch(/not in (?:the|our) catalogue|catalogue mein nahi/iu);
    expect(body.reply).toMatch(/\?/u);
    expect(body.links.some((l) => l.href.startsWith('/shop'))).toBe(true);
    // A guest is invited to sign up, returning to the same search.
    const signup = body.links.find((l) => l.href.startsWith('/login'));
    expect(signup?.href).toContain('next=');
    expect(body.reply).not.toMatch(/https?:\/\//u);
  });
});

describe('live 2026-12-16: a signed-in customer on the website gets only the site link', () => {
  it('no sign-up link for an account holder', async () => {
    const t = await setup([{ text: 'Kaunsi gaadi ke liye chahiye?' }], []);
    await ensureUser(t.db, {
      firebaseUid: 'live1-member',
      phone: '+919833333333',
      email: null,
      emailVerified: false,
    });
    const token = t.verifier.add('live1-member-token-0000000000', {
      firebaseUid: 'live1-member',
      phone: '+919833333333',
    });
    const res = await t.app.request('/v1/assistant/messages', {
      ...post([{ role: 'user', text: '6203 bearing hai?' }]),
      headers: { 'Content-Type': 'application/json', ...bearer(token) },
    });
    const body = (await res.json()) as Answer;
    expect(body.links.some((l) => l.href.startsWith('/shop'))).toBe(true);
    expect(body.links.some((l) => l.href.startsWith('/login'))).toBe(false);
  });
});

describe('review 2026-12-16: the bot says what it is', () => {
  it.each([
    ['are you a bot?', /automated assistant and not a human/u],
    ['aap bot ho ya insaan?', /insaan nahi/u],
    ['क्या आप बॉट हैं?', /इंसान नहीं/u],
  ])('"%s" is answered at once, without the model, on the website', async (q, expected) => {
    const t = await setup([{ text: 'Exide Mileage 35Ah is available to order.' }]);
    const body = await ask(t, [{ role: 'user', text: q }]);
    expect(body.reply).toMatch(expected);
    expect(body.reply).toContain('7978776551');
    expect(t.model.calls).toHaveLength(0);
  });
  it('a bot question is never swallowed by the unmatched-part flow or the delivery add-on', async () => {
    const t = await setup([{ text: 'ok' }], []);
    const body = await ask(t, [
      { role: 'user', text: '6203 bearing hai?' },
      { role: 'assistant', text: 'Kaunsi gaadi ke liye?' },
      { role: 'user', text: 'are you a bot?' },
    ]);
    expect(body.reply).toMatch(/not a human|insaan nahi/u);
    expect(body.links).toEqual([]);
  });
  it('the system prompt tells the model to say plainly that it is automated, and never to hide it', () => {
    const p = buildSystemPrompt([]);
    expect(p).toMatch(/automated assistant, not a human/iu);
    expect(p).not.toMatch(/being an AI|or being an ai/iu);
  });
});

describe('review 2026-12-16: the identity line comes first, the real answer follows', () => {
  it.each(["are you a bot? my order hasn't arrived", 'are you a bot or a person? I want a refund'])(
    '"%s": the honest line, then the normal trouble and hand-off handling',
    async (q) => {
      const t = await setup([{ text: 'I am sorry about that. Contact support on WhatsApp: 7978776551.' }]);
      const body = await ask(t, [{ role: 'user', text: q }]);
      expect(body.reply).toMatch(
        /^I'm the MechDost virtual assistant, an automated assistant and not a human\./u,
      );
      expect(body.reply).toMatch(/sorry about that/iu);
      expect(body.reply.match(/7978776551/gu)).toHaveLength(1);
      expect(body.handoff).toBe(true);
      expect(t.model.calls).toHaveLength(1);
    },
  );
  it('a model that repeats the identity sentence is not said twice', async () => {
    const t = await setup([
      {
        text: "Yes, I'm MechDost's automated assistant, not a human. Contact support on WhatsApp: 7978776551.",
      },
    ]);
    const body = await ask(t, [{ role: 'user', text: "are you a bot? my order hasn't arrived" }]);
    expect(body.reply.match(/automated assistant/giu)).toHaveLength(1);
    expect(body.reply.match(/7978776551/gu)).toHaveLength(1);
  });
  it('a real question next to it is answered after the identity line', async () => {
    const t = await setup([{ text: 'Exide Mileage 35Ah fits the Swift and is available to order.' }]);
    const body = await ask(t, [{ role: 'user', text: 'are you a bot? which battery for my Swift' }]);
    expect(body.reply).toMatch(/^I'm the MechDost virtual assistant/u);
    expect(body.reply).toContain('Exide Mileage 35Ah fits the Swift');
    expect(body.cards.length).toBeGreaterThan(0);
  });
});

describe('review 2026-12-16: one PIN, one delivery sentence', () => {
  it('a six-digit part number is not a PIN: "bearing 628901 delivery kab tak?" gets no delivery answer for 628901', async () => {
    const t = await setup([{ text: 'Bearing 6289 ke liye gaadi ka naam bataiye.' }]);
    const body = await ask(t, [{ role: 'user', text: 'bearing 628901 delivery kab tak?' }]);
    expect(body.reply).not.toContain('628901');
  });
  it('the model already talks about delivery time: that sentence is replaced by the real answer, never both', async () => {
    const t = await setup([
      { text: 'Exide Mileage 35Ah fits the Activa. Delivery takes about 3 days. Anything else?' },
    ]);
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa, deliver to 560001?' }]);
    expect(body.reply).toContain('560001');
    expect(body.reply).not.toMatch(/3 days/u);
    expect(body.reply.match(/deliver/giu)?.length ?? 0).toBeLessThanOrEqual(2);
    expect(body.reply).toContain('Anything else?');
  });
});

describe('review 2026-12-16: the support phone edited in the admin settings is the one in the identity reply', () => {
  it('shows the phone from the company details, and the built-in one when none is set', async () => {
    const db = await testDb();
    const staff = await ensureUser(db, {
      firebaseUid: 'live1-staff',
      phone: '+919844444444',
      email: null,
      emailVerified: false,
    });
    const before = await getCompany(db);
    await saveCompany(db, {
      details: { supportPhone: '9999911111' },
      expectedVersion: before.version,
      staffUserId: staff.id,
    });
    try {
      const t = await setup([{ text: 'ok' }]);
      const body = await ask(t, [{ role: 'user', text: 'are you a bot?' }]);
      expect(body.reply).toContain('9999911111');
      expect(body.reply).not.toContain('7978776551');
    } finally {
      const now = await getCompany(db);
      await saveCompany(db, {
        details: { supportPhone: '' },
        expectedVersion: now.version,
        staffUserId: staff.id,
      });
    }
    const t2 = await setup([{ text: 'ok' }]);
    expect((await ask(t2, [{ role: 'user', text: 'are you a bot?' }])).reply).toContain('7978776551');
  });
});
