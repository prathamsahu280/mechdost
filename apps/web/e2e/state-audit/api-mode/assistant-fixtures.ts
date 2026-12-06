/**
 * Typed fixtures of the customer assistant and its admin screens (founder 2026-12-01; spec 18):
 * - `ADM-AICOST` (`aicost=loading|error|empty|data`, `period`), Admin → AI usage & cost;
 * - `ADM-CHATBOT` (`chatbot=loading|error|suggestions-empty|suggestions|answers|flagged|notes`, `editor`), Admin →
 *   Chatbot; `editor=stale` makes the save answer 409 STALE_FAQ;
 * - `ASSIST-PANEL` (`panel=open|typing|free-answer|model-answer-cards|handoff|capped|error|voted`), the chat panel.
 * The staff member is a super admin holding `ai_cost:read` and `assistant:manage` (the `/me` permissions list), so the
 * sections show. Every body is typed with the shared DTO and checked by its schema; `stress=long-text` uses long words.
 */
import { AiUsageView, AI_FEATURES, type AiUsageView as AiUsageViewDto } from '@mechdost/shared/ai-usage';
import {
  AdminChatbotView,
  AssistantAnswerDto,
  type AdminChatbotView as ChatbotView,
  type AdminFaqDto,
  type AdminSuggestionDto,
} from '@mechdost/shared/assistant';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';

const LONG_EN = 'Supercalifragilisticexpialidocious-engine-oil-question-that-keeps-going';
const LONG_HI = 'बहुत-लंबा-इंजन-ऑयल-का-सवाल-जो-ख़त्म-ही-नहीं-होता-और-चलता-रहता-है';
const long = (c: AuditCase) => c.state.stress === 'long-text';
const word = (c: AuditCase) => (c.locale === 'hi' ? LONG_HI : LONG_EN);

function staffMe(c: AuditCase): Mock {
  return {
    method: 'GET',
    path: /^\/me$/,
    reply: (): Reply => ({
      body: {
        name: 'Audit User',
        phone: '+919876543210',
        email: 'audit@example.com',
        emailVerified: true,
        language: c.locale,
        version: 1,
        roles: [{ role: 'super_admin', shopId: null, workshopId: null }],
        permissions: ['ai_cost:read', 'assistant:manage', 'settings:read', 'analytics:read'],
      },
    }),
  };
}

// ── Admin → AI usage & cost ────────────────────────────────────────────────────────────────────────────────────

const day = (i: number) => new Date(Date.now() - (30 - i) * 86_400_000).toISOString().slice(0, 10);

function totals(calls: number, scale: number) {
  return {
    calls,
    inputTokens: 600 * calls * scale,
    cacheWriteTokens: 40 * calls * scale,
    cacheReadTokens: 2_400 * calls * scale,
    outputTokens: 150 * calls * scale,
    costPaise: Math.round(0.17 * calls * scale),
  };
}

function aiView(c: AuditCase): AiUsageViewDto {
  const empty = c.state.aicost === 'empty';
  const scale = long(c) ? 10_000 : 1;
  const period = (from: string, mult: number) => {
    const byFeature = empty
      ? []
      : AI_FEATURES.map((feature, i) => ({ feature, ...totals((40 - i * 7) * mult, scale) }));
    const sum = byFeature.reduce(
      (t, f) => ({
        calls: t.calls + f.calls,
        inputTokens: t.inputTokens + f.inputTokens,
        cacheWriteTokens: t.cacheWriteTokens + f.cacheWriteTokens,
        cacheReadTokens: t.cacheReadTokens + f.cacheReadTokens,
        outputTokens: t.outputTokens + f.outputTokens,
        costPaise: t.costPaise + f.costPaise,
      }),
      totals(0, 1),
    );
    return { from, total: sum, byFeature };
  };
  return {
    today: period(day(30), 1),
    week: period(day(26), 5),
    month: period(`${day(30).slice(0, 8)}01`, 20),
    daily: Array.from({ length: 31 }, (_, i) => ({
      day: day(i),
      costPaise: empty ? 0 : Math.round((20 + ((i * 37) % 60)) * scale),
      calls: empty ? 0 : 100 + ((i * 13) % 50),
    })),
    caps: { assistantDailyCostCapPaise: 30_000, assistantDailyMessages: 500 },
    inrPerUsd: 90,
  };
}

export function aiCostMocks(c: AuditCase): Mock[] {
  return [
    staffMe(c),
    {
      method: 'GET',
      path: /^\/admin\/ai-usage$/,
      schema: AiUsageView,
      reply: (): Reply => {
        if (c.state.aicost === 'error') return { status: 500, code: 'INTERNAL' };
        if (c.state.aicost === 'loading') return { body: aiView(c), delayMs: 60_000 };
        return { body: aiView(c) };
      },
    },
  ];
}

// ── Admin → Chatbot ────────────────────────────────────────────────────────────────────────────────────────────

const now = () => new Date().toISOString();

function faq(c: AuditCase, i: number, kind: 'faq' | 'note'): AdminFaqDto {
  const w = long(c) ? ` ${word(c)}` : '';
  return {
    id: `0190a000-0000-7000-8000-00000000000${String(i)}`,
    key: `${kind}-${String(i)}`,
    kind,
    topic: (['delivery', 'payments', 'cancel_refund', 'workshop'] as const)[i % 4] ?? 'general',
    phrasings: {
      en: [`do you deliver to my area${w}`, 'delivery charge kitna hai'],
      hi: ['क्या आप मेरे इलाके में डिलीवरी करते हैं'],
      hinglish: ['mere area me delivery hoti hai kya'],
    },
    answer: {
      en:
        kind === 'note'
          ? `Diwali week: deliveries may take one extra day.${w}`
          : `Enter your PIN code on any product page to see delivery for your area.${w}`,
      hi:
        kind === 'note'
          ? 'दिवाली के हफ़्ते में डिलीवरी में एक दिन ज़्यादा लग सकता है।'
          : 'अपने इलाके की डिलीवरी देखने के लिए किसी भी प्रोडक्ट पेज पर अपना PIN डालें।',
      hinglish: kind === 'note' ? '' : 'Apne area ki delivery dekhne ke liye product page par PIN daalein.',
    },
    link:
      kind === 'note'
        ? null
        : {
            href: '/policies/delivery',
            label: { en: 'Delivery and payment', hi: 'डिलीवरी और भुगतान', hinglish: 'Delivery aur payment' },
          },
    active: i !== 2,
    source: (['seed', 'admin', 'suggestion', 'auto'] as const)[i % 4] ?? 'seed',
    sourceRef: i % 4 === 0 ? 'packages/shared/src/i18n/en.json policies.delivery.pinBody' : null,
    adminEdited: i % 2 === 1,
    version: 1,
    updatedAt: now(),
  };
}

function suggestion(c: AuditCase, i: number, status: AdminSuggestionDto['status']): AdminSuggestionDto {
  const w = long(c) ? ` ${word(c)}` : '';
  return {
    id: `0190b000-0000-7000-8000-00000000000${String(i)}`,
    clusterKey: `cluster ${String(i)}`,
    status,
    canonicalQuestion: `do you sell helmets for kids${w}`,
    variants: {
      en: ['do you sell helmets for kids', 'kids helmet available?'],
      hi: ['बच्चों का हेलमेट मिलता है?'],
      hinglish: ['bacchon ka helmet milta hai kya'],
    },
    answer: {
      en: `Yes, look under Accessories in the shop.${w}`,
      hi: 'हाँ, शॉप में एक्सेसरीज़ देखें।',
      hinglish: 'Haan, shop me Accessories dekhein.',
    },
    answerSource: i % 2 === 0 ? 'consolidated' : 'model_common',
    occurrences: 12 - i,
    avgCostMicroPaise: 160_000,
    consistent: i !== 1,
    downVotes: i === 1 ? 2 : 0,
    faqId: status === 'pending' ? null : `0190a000-0000-7000-8000-00000000000${String(i)}`,
    version: 1,
    createdAt: now(),
  };
}

function chatbotView(c: AuditCase): ChatbotView {
  const state = c.state.chatbot ?? 'suggestions';
  const faqs = [0, 1, 2, 3].map((i) => faq(c, i, 'faq'));
  const notes = state === 'notes' ? [faq(c, 5, 'note'), faq(c, 6, 'note')] : [];
  const suggestions =
    state === 'suggestions-empty'
      ? []
      : [suggestion(c, 0, 'pending'), suggestion(c, 1, 'pending'), suggestion(c, 2, 'auto_published')];
  return {
    faqs: [...faqs, ...notes],
    suggestions,
    stats: {
      days: 30,
      freeAnswers: long(c) ? 123_456_789 : 1_240,
      aiAnswers: long(c) ? 98_765_432 : 860,
      aiCostPaise: long(c) ? 987_654_321 : 14_620,
      savedPaise: long(c) ? 876_543_210 : 21_080,
      pendingSuggestions: state === 'suggestions-empty' ? 0 : 2,
      votesUp: 310,
      votesDown: 24,
      flaggedFaqIds: state === 'flagged' ? [faqs[0]?.id ?? ''] : [],
    },
  };
}

export function chatbotMocks(c: AuditCase): Mock[] {
  const stale = c.state.editor === 'stale';
  const write = (): Reply =>
    stale ? { status: 409, code: 'STALE_FAQ' } : { body: { version: 2, id: 'x', faqId: 'x', ok: true } };
  return [
    staffMe(c),
    {
      method: 'GET',
      path: /^\/admin\/assistant$/,
      schema: AdminChatbotView,
      reply: (): Reply => {
        if (c.state.chatbot === 'error') return { status: 500, code: 'INTERNAL' };
        if (c.state.chatbot === 'loading') return { body: chatbotView(c), delayMs: 60_000 };
        return { body: chatbotView(c) };
      },
    },
    { method: 'POST', path: /^\/admin\/assistant\/faqs$/, reply: write },
    { method: 'PUT', path: /^\/admin\/assistant\/faqs\/[0-9a-f-]+$/, reply: write },
    {
      method: 'POST',
      path: /^\/admin\/assistant\/suggestions\/[0-9a-f-]+\/(approve|dismiss)$/,
      reply: write,
    },
  ];
}

// ── Customer assistant panel ───────────────────────────────────────────────────────────────────────────────────

function answer(c: AuditCase): Reply {
  const hi = c.locale === 'hi';
  const w = long(c) ? ` ${word(c)}` : '';
  const base = {
    model: 'claude-haiku-5-5',
    style: hi ? ('hi' as const) : ('en' as const),
    tools: [],
    cards: [],
    link: null,
    links: [],
    id: '0190c000-0000-7000-8000-000000000001',
  };
  switch (c.state.panel) {
    case 'typing':
      return { body: { ...base, kind: 'answer', handoff: false, reply: 'ok' }, delayMs: 60_000 };
    case 'free-answer':
      return {
        body: {
          ...base,
          model: 'faq',
          kind: 'faq',
          handoff: false,
          reply:
            (hi
              ? 'अपने इलाके की डिलीवरी देखने के लिए किसी भी प्रोडक्ट पेज पर अपना PIN डालें।'
              : 'Enter your PIN code on any product page to see delivery for your area.') + w,
          link: {
            href: hi ? '/hi/policies/delivery' : '/policies/delivery',
            label: hi ? 'डिलीवरी और भुगतान' : 'Delivery and payment',
          },
        },
      };
    case 'model-answer-cards':
      return {
        body: {
          ...base,
          kind: 'answer',
          handoff: false,
          tools: ['search_products'],
          reply:
            (hi
              ? 'Exide की 35Ah बैटरी ₹4,321 में है और अभी ऑर्डर हो सकती है।'
              : 'The Exide Mileage 35Ah is ₹4,321 and can be ordered now.') + w,
          cards: [
            {
              kind: 'product',
              title: `${hi ? 'Exide 35Ah बैटरी' : 'Exide Mileage ML38B20L 35Ah'}${w}`,
              subtitle: '₹4,321',
              href: '/shop/exide-mileage-35ah',
            },
            {
              kind: 'product',
              title: hi ? 'Amaron 35Ah बैटरी' : 'Amaron Go 35Ah',
              subtitle: '₹4,050',
              href: '/shop/amaron-go-35ah',
            },
            {
              kind: 'workshop',
              title: hi ? 'साहू ऑटो वर्क्स' : 'Sahu Auto Works',
              subtitle: hi ? 'शंकर नगर · 1.8 km' : 'Shankar Nagar · 1.8 km',
              href: '/workshops/sahu-auto-works',
            },
          ],
        },
      };
    case 'handoff':
      return {
        body: {
          ...base,
          id: null,
          kind: 'handoff',
          handoff: true,
          reply:
            (hi
              ? 'यह मैं यहाँ हल नहीं कर सकता। WhatsApp पर सहायता से बात करें: 7978776551।'
              : "I can't sort this out here. Contact support on WhatsApp: 7978776551.") + w,
        },
      };
    case 'capped':
      return {
        body: {
          ...base,
          id: null,
          kind: 'capped',
          handoff: true,
          reply: hi
            ? 'अभी मैं थोड़ी देर के लिए रुका हूँ। जल्दी जवाब के लिए WhatsApp पर सहायता से बात करें: 7978776551।'
            : "I'm taking a short break. For a quick answer, contact support on WhatsApp: 7978776551.",
        },
      };
    case 'error':
      return { status: 500, code: 'INTERNAL' };
    case undefined:
    default:
      return {
        body: {
          ...base,
          kind: 'answer',
          handoff: false,
          reply: (hi ? 'ज़रूर, बताइए आपकी गाड़ी कौन सी है?' : 'Sure, which vehicle do you have?') + w,
        },
      };
  }
}

export function assistantPanelMocks(c: AuditCase): Mock[] {
  return [
    { method: 'POST', path: /^\/assistant\/messages$/, schema: AssistantAnswerDto, reply: () => answer(c) },
    { method: 'POST', path: /^\/assistant\/feedback$/, reply: (): Reply => ({ body: { ok: true } }) },
  ];
}
