/**
 * Mechanic Network settings a member can see (founder 2026-12-24): questions switched off (`posts.types.question`), no exact-pin
 * choice on "Pin my garage" (Q-PIN-1), a closed question, data saver kept with the member, and a job of a paused workshop. The
 * server rules behind them are tested in `packages/db/test/ustaad-qa.test.ts`, `ustaad-local.test.ts` and `ustaad-members.test.ts`.
 */
import type { Page } from '@playwright/test';
import { LocationDto, MyLocationDto, JobDto } from '@mechdost/shared/ustaad/dto/local';
import { ChoicesDto } from '@mechdost/shared/ustaad/dto/members';
import { MyMonthAwardDto } from '@mechdost/shared/ustaad/dto/recognition';
import { QuestionDetailDto, type LearnView, type QuestionDetail } from '@mechdost/shared/ustaad/dto/qa';
import type { Mock } from '../state-audit/api-mode/mock-api.ts';
import { askMember, questionStates } from '../state-audit/api-mode/ustaad-ask-fixtures.ts';
import { jobs, ustaadLearnMocks } from '../state-audit/api-mode/ustaad-member-fixtures.ts';
import { buildCases, type AuditCase } from '../state-audit/cases.ts';
import { localised } from '../state-audit/harness.ts';
import { expect, test } from './open.ts';

const WORDS = {
  en: {
    ask: 'Ask a question',
    paused: 'New questions are paused',
    all: 'See all questions',
    closed: 'Closed · 2 answers',
    closedNote: /This question is closed because nobody added anything/,
    pinTitle: 'Pin my garage',
    zone: 'Count me in my area total',
    confirm: 'This is my garage',
    pinSaved: 'Location confirmed. Others see only your area.',
    onlyYou: 'Your exact pin: only you and MechDost staff see it.',
    saver: 'Data saver',
    hiddenJob: /Only you can see this job/,
  },
  hi: {
    ask: 'सवाल पूछें',
    paused: 'नए सवाल अभी रुके हैं',
    all: 'सभी सवाल देखें',
    closed: 'बंद · 2 जवाब',
    closedNote: /इसलिए यह सवाल बंद है/,
    pinTitle: 'मेरा गैराज नक्शे पर',
    zone: 'इलाके की गिनती में मुझे जोड़ें',
    confirm: 'यही मेरा गैराज है',
    pinSaved: 'जगह सेव हो गई। दूसरों को सिर्फ़ आपका इलाका दिखेगा।',
    onlyYou: 'सही जगह: सिर्फ़ आप और MechDost स्टाफ़ देखते हैं।',
    saver: 'डेटा बचत',
    hiddenJob: /यह नौकरी सिर्फ़ आपको दिखती है/,
  },
} as const;
const LOCALES = ['en', 'hi'] as const;
/** The answer of both location calls. */
const LocationOut = {
  parse: (v: unknown) => ({ location: MyLocationDto.parse((v as { location: unknown }).location) }),
};
const auditCase = (locale: 'en' | 'hi'): AuditCase => {
  const c = buildCases().find((x) => x.code === 'API-USTAAD-ASK');
  if (!c) throw new Error('no audit row');
  return { ...c, locale, state: {} };
};
/** Data saver off loads each lesson's first picture. */
const NO_PICTURES: Mock = {
  method: 'GET',
  path: /^\/ustaad\/media\/[^/]+\/url$/,
  reply: () => ({ status: 404, code: 'NOT_FOUND' }),
};
const NO_AWARD: Mock = {
  method: 'GET',
  path: /^\/ustaad\/me\/month-award$/,
  schema: MyMonthAwardDto,
  reply: () => ({ body: { award: null } }),
};
/** Every link that opens the ask page. */
const askLinks = (page: Page) => page.locator('main a[href$="/ustaad/ask/new"]');

for (const locale of LOCALES) {
  const w = WORDS[locale];

  test(`${locale}: questions switched off: no way to ask on Home, the list or Create, and the ask page says so`, async ({
    page,
    open,
  }) => {
    await open({
      role: 'customer',
      path: '/ustaad',
      row: 'API-USTAAD-FEED',
      locale,
      own: [askMember(false), NO_AWARD],
    });
    await expect(askLinks(page)).toHaveCount(0);
    await expect(page.locator('#ustaad-ask')).toHaveCount(0);

    await page.goto(localised('/ustaad/create', locale));
    await expect(page.locator('main fieldset').first()).toBeVisible();
    await expect(askLinks(page)).toHaveCount(0);

    await page.goto(localised('/ustaad/ask/new', locale));
    const heading = page.getByRole('heading', { level: 1, name: w.paused });
    await expect(heading).toBeFocused();
    await expect(page.locator('main input, main textarea')).toHaveCount(0);
    await page.getByRole('link', { name: w.all }).click();
    await expect(page).toHaveURL(/\/ustaad\/ask$/);
    await expect(askLinks(page)).toHaveCount(0);
  });

  test(`${locale}: questions on: asking is offered, and a closed question says so in the list and on its page`, async ({
    page,
    open,
  }) => {
    const closed = questionStates(auditCase(locale)).find((q) => q.status === 'closed' && q.answers === 2);
    if (!closed) throw new Error('no closed question');
    const thread: QuestionDetail = {
      ...closed,
      body: null,
      bodyOriginal: null,
      correction: 'none',
      voiceMediaId: null,
      bestAnswerId: null,
      vehicleModel: null,
      can: { answer: false, chooseBest: false },
      answerList: [],
    };
    const own: Mock[] = [
      askMember(true),
      {
        method: 'GET',
        path: /^\/ustaad\/questions\/UQ-/,
        schema: QuestionDetailDto,
        reply: () => ({ body: thread }),
      },
    ];
    await open({ role: 'customer', path: '/ustaad/ask', row: 'API-USTAAD-ASK', locale, own });
    await expect(page.getByRole('link', { name: w.ask })).toBeVisible();
    await expect(page.locator('main li').filter({ hasText: closed.title ?? '' })).toContainText(w.closed);
    await page.goto(localised(`/ustaad/q/${closed.code}`, locale));
    await expect(page.getByText(w.closedNote)).toBeVisible();
    await expect(page.locator('main textarea')).toHaveCount(0);
  });

  test(`${locale}: pin my garage offers two choices, never the exact pin, and the save does not mention it`, async ({
    page,
    open,
  }) => {
    // Raipur; a choice stored before the change stays the server's business.
    const stored = {
      lat: 21.2514,
      lng: 81.6296,
      accuracyM: 15,
      source: 'gps' as const,
      landmark: null,
      zoneCell: 'q0r0',
      useForVerify: false,
      countInZone: false,
      shareExact: true,
      exactAudience: 'all_verified' as const,
      hidden: false,
      verified: false,
      confirmedAt: '2026-12-01T06:30:00.000Z',
      version: 3,
    };
    const sent: unknown[] = [];
    await open({
      role: 'customer',
      path: '/ustaad/me/location',
      row: 'API-USTAAD-LEARN',
      locale,
      own: [
        {
          method: 'GET',
          path: /^\/ustaad\/me\/location$/,
          schema: LocationOut,
          reply: () => ({ body: { location: stored } }),
        },
        {
          method: 'PUT',
          path: /^\/ustaad\/me\/location$/,
          schema: LocationOut,
          reply: ({ body }) => {
            LocationDto.parse(body);
            sent.push(body);
            return { body: { location: { ...stored, countInZone: true } } };
          },
        },
      ],
    });
    await expect(page.getByRole('heading', { level: 1, name: w.pinTitle })).toBeVisible();
    await expect(page.getByRole('switch')).toHaveCount(2);
    await expect(page.locator('main input[type="radio"]')).toHaveCount(0);
    await expect(page.getByText(w.onlyYou)).toBeVisible();
    await page.getByRole('switch', { name: w.zone }).check({ force: true });
    await page.getByRole('button', { name: w.confirm }).click();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toMatchObject({ countInZone: true });
    expect(sent[0]).not.toHaveProperty('shareExact');
    expect(sent[0]).not.toHaveProperty('exactAudience');
    await expect(page.getByText(w.pinSaved)).toBeVisible();
  });
}

test('data saver: the member record decides, not an old choice left on this phone; a tap saves to it', async ({
  page,
  open,
}) => {
  const saved: unknown[] = [];
  // Left by whoever used this phone before the choice moved to the member.
  await page.addInitScript(() => {
    if (window.localStorage.getItem('seeded-saver') === '1') return;
    window.localStorage.setItem('seeded-saver', '1');
    window.localStorage.setItem('mechdost-ustaad-data-saver', 'off');
  });
  const choices = {
    dmMode: 'request',
    suggestMe: true,
    correctionMode: 'suggest',
    canChangeCorrection: true,
    dataSaver: true,
    consents: {
      ustaad_profile: true,
      ustaad_directory: false,
      ustaad_training: false,
      ustaad_offers: false,
      ustaad_voice: false,
      ustaad_correction: false,
    },
    version: 7,
  };
  await open({
    role: 'customer',
    path: '/ustaad/learn',
    row: 'API-USTAAD-LEARN',
    own: [
      {
        method: 'PUT',
        path: /^\/ustaad\/me\/choices$/,
        reply: ({ body }) => {
          saved.push(ChoicesDto.parse(body));
          return { body: { ...choices, dataSaver: (body as { dataSaver: boolean }).dataSaver } };
        },
      },
      NO_PICTURES,
    ],
  });
  const saver = page.getByRole('switch', { name: WORDS.en.saver });
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('mechdost-ustaad-data-saver')))
    .toBeNull();
  await expect(page.getByRole('button', { name: 'Mark as watched' })).toBeVisible();
  await expect(saver).toBeChecked();
  expect(saved).toEqual([]);
  await saver.uncheck({ force: true });
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toEqual({ dataSaver: false, expectedVersion: 1 });
  await expect(saver).not.toBeChecked();
});

test('data saver off stays off after progress on a lesson', async ({ page, open }) => {
  const lessons = ustaadLearnMocks().find((m) => String(m.path).includes('learn'));
  if (!lessons) throw new Error('no lessons');
  await open({
    role: 'customer',
    path: '/ustaad/learn',
    row: 'API-USTAAD-LEARN',
    own: [
      {
        ...lessons,
        reply: (ctx) => ({ body: { ...(lessons.reply(ctx).body as LearnView), dataSaver: false } }),
      },
      {
        method: 'PUT',
        path: /^\/ustaad\/learn\/[^/]+\/progress$/,
        reply: () => ({ body: { watchedSeconds: 0, completed: true } }),
      },
      NO_PICTURES,
    ],
  });
  const saver = page.getByRole('switch', { name: WORDS.en.saver });
  await expect(saver).not.toBeChecked();
  await page.getByRole('button', { name: 'Mark as watched' }).click();
  await expect(page.getByText('Marked as watched.')).toBeVisible();
  await expect(saver).not.toBeChecked();
});

test('data saver: a save that fails puts the switch back and says so', async ({ page, open }) => {
  await open({
    role: 'customer',
    path: '/ustaad/learn',
    row: 'API-USTAAD-LEARN',
    own: [
      { method: 'PUT', path: /^\/ustaad\/me\/choices$/, reply: () => ({ status: 500, code: 'INTERNAL' }) },
      NO_PICTURES,
    ],
  });
  const saver = page.getByRole('switch', { name: WORDS.en.saver });
  await expect(saver).toBeChecked();
  await saver.uncheck({ force: true });
  await expect(page.getByText('That did not work. Check your internet and try again.')).toBeVisible();
  await expect(saver).toBeChecked();
});

for (const locale of LOCALES)
  test(`${locale}: the poster of a job hears that only they see it while the workshop is paused`, async ({
    page,
    open,
  }) => {
    const [first] = jobs(auditCase(locale));
    if (!first) throw new Error('no job');
    const job = { ...first, code: 'UJ-RPR-2026-AAAAA2', mine: true, hiddenFromOthers: true };
    await open({
      role: 'customer',
      path: `/ustaad/jobs/${job.code}`,
      row: 'API-USTAAD-JOBS',
      locale,
      own: [
        {
          method: 'GET',
          path: /^\/ustaad\/jobs\/UJ-[A-Z0-9-]+$/,
          schema: JobDto,
          reply: () => ({ body: job }),
        },
        {
          method: 'GET',
          path: /^\/ustaad\/jobs\/[^/]+\/applications$/,
          reply: () => ({ body: { items: [], next: null } }),
        },
      ],
    });
    await expect(page.getByText(WORDS[locale].hiddenJob)).toBeVisible();
  });
