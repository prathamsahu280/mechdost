import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Voice first on the Mechanic Network (founder 2026-12-08: "make the mic button the biggest one on every screen";
 * spec 23 § 10c). The browser speech recogniser is replaced by a fake that "hears" one sentence, so the test runs the
 * same in headless Chromium; a second fake removes it to check the fallback. The fake microphone covers voice notes.
 */
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

const HEARD = 'clutch plate slipping on Splendor';

/**
 * Speak to type ships OFF (Q-VOICE-1, lead 2026-12-08). Tests of the feature turn the admin switch on the way the
 * demo reads it (the demo `me()` answer follows this key).
 */
async function dictationOn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('mechdost.demo.ustaad_dictation', 'on');
  });
}

/** A recogniser that hears HEARD once (interim first, then final) and ends, as Chrome does with continuous = false. */
async function fakeSpeech(page: Page) {
  await dictationOn(page);
  await page.addInitScript((heard: string) => {
    class FakeRecognition {
      lang = '';
      continuous = true;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      private ended = false;
      start() {
        (window as unknown as { __speechLang?: string }).__speechLang = this.lang;
        const result = (final: boolean, text: string) =>
          Object.assign([{ transcript: text }], { isFinal: final });
        setTimeout(() => {
          this.onresult?.({ resultIndex: 0, results: [result(false, heard.split(' ')[0] ?? '')] });
        }, 150);
        setTimeout(() => {
          this.onresult?.({ resultIndex: 0, results: [result(true, heard)] });
          this.end();
        }, 400);
      }
      stop() {
        this.end();
      }
      abort() {
        this.end();
      }
      private end() {
        if (this.ended) return;
        this.ended = true;
        this.onend?.();
      }
    }
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: FakeRecognition, configurable: true });
    Object.defineProperty(window, 'SpeechRecognition', { value: FakeRecognition, configurable: true });
  }, HEARD);
}

/** A browser without speech-to-text (Firefox, some in-app browsers). */
async function noSpeech(page: Page) {
  await dictationOn(page);
  await page.addInitScript(() => {
    for (const k of ['webkitSpeechRecognition', 'SpeechRecognition']) {
      try {
        Reflect.deleteProperty(window, k);
        Reflect.deleteProperty(Object.getPrototypeOf(window) as object, k);
      } catch {
        // Non-configurable in some builds: shadow it instead.
      }
      if (k in window) Object.defineProperty(window, k, { value: undefined, configurable: true });
    }
  });
}

test('default: Speak to type is off, so no Speak button anywhere; the voice-first layout still ships', async ({
  page,
}) => {
  // A working recogniser is present: only the admin default hides the feature.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'webkitSpeechRecognition', {
      value: function Fake() {
        return undefined;
      },
      configurable: true,
    });
  });
  await signIn(page);
  for (const path of ['/ustaad/ask/new', '/ustaad/jobs/new', '/ustaad/discover', '/hi/ustaad/ask/new']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.querySelectorAll('[data-slot="dictate-button"]').length))
      .toBe(0);
    await expect(page.getByRole('button', { name: /^(Speak|बोलकर लिखें),/ })).toHaveCount(0);
  }
  // Discover: the search box keeps its normal width and the Search button keeps its word. The /hi visit above left the
  // Hindi locale cookie, so it is cleared first and the English page is checked (lead 2026-12-08).
  await page.context().clearCookies({ name: 'NEXT_LOCALE' });
  await page.goto('/ustaad/discover');
  const box = await page.getByRole('combobox', { name: 'Search name, area or work' }).boundingBox();
  const row = await page.getByRole('search').boundingBox();
  expect((box?.width ?? 0) / (row?.width ?? 1)).toBeGreaterThan(0.45);
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toContainText('Search');
  // Voice first itself is on: the voice-note mic and the Speak lead tile.
  await page.goto('/ustaad/ask/new');
  await expect(page.getByRole('button', { name: 'Record voice note' })).toBeVisible();
  await page.goto('/ustaad/create');
  const tile = await heightOf(page, /^Speak$/);
  const camera = await heightOf(page, 'Take photo');
  expect(tile.width).toBeGreaterThan(camera.width * 1.5);
});

async function signIn(page: Page) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto('/login');
  await page.getByLabel('Mobile number or email').fill('9000000003');
  await page.getByLabel('Password', { exact: true }).fill('Raipur@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('One-time code').fill('123456');
  await expect(page).not.toHaveURL(/\/login/);
}

async function heightOf(page: Page, name: RegExp | string) {
  const box = await page.getByRole('button', { name }).first().boundingBox();
  if (!box) throw new Error(`${String(name)} not laid out`);
  return box;
}

test('ask: Speak fills the question line, typing stays editable, words counted not sent', async ({
  page,
}) => {
  const events: string[] = [];
  await page.exposeFunction('__trackSeen', (e: string) => {
    events.push(e);
  });
  await page.addInitScript(() => {
    window.addEventListener('mechdost:track', (e) => {
      const d = (e as CustomEvent<{ event: string; props: unknown }>).detail;
      void (window as unknown as { __trackSeen: (s: string) => Promise<void> }).__trackSeen(
        `${d.event} ${JSON.stringify(d.props)}`,
      );
    });
  });
  await fakeSpeech(page);
  await signIn(page);
  await page.goto('/ustaad/ask/new');
  const speak = page.getByRole('button', { name: /^Speak, Your question in one line/ });
  // The 96 px voice-note mic stays the biggest; Speak to type is at least 56 px.
  expect((await speak.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);
  expect((await heightOf(page, 'Record voice note')).height).toBeGreaterThan(
    (await speak.boundingBox())?.height ?? 0,
  );
  await speak.click();
  const field = page.getByRole('textbox', { name: 'Your question in one line (vehicle + problem)' });
  await expect(field).toHaveValue(HEARD);
  await expect(page.getByRole('status').filter({ hasText: '5 words added' })).toBeAttached();
  expect(await page.evaluate(() => (window as unknown as { __speechLang?: string }).__speechLang)).toBe(
    'en-IN',
  );
  // Typing still works after speaking.
  await field.press('End');
  await field.pressSequentially(' since morning');
  await expect(field).toHaveValue(`${HEARD} since morning`);
  await expect
    .poll(() => events.find((e) => e.startsWith('ustaad_voice_used')))
    .toBe('ustaad_voice_used {"screen":"ask","mode":"dictation","words":5}');
  expect(events.some((e) => e.startsWith('ustaad_voice_started {"screen":"ask","mode":"dictation"}'))).toBe(
    true,
  );
  expect(events.join('\n')).not.toContain('clutch');
});

test('Hindi: बोलकर लिखें listens in hi-IN', async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page);
  await page.goto('/hi/ustaad/ask/new');
  await page.getByRole('button', { name: /^बोलकर लिखें,/ }).click();
  await expect(page.getByRole('button', { name: /^बोलकर लिखें,/ })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __speechLang?: string }).__speechLang))
    .toBe('hi-IN');
});

test('Discover: the round mic beside the search box fills the search', async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page);
  await page.goto('/ustaad/discover');
  const mic = page.getByRole('button', { name: /^Speak, Search name, area or work/ });
  const box = await mic.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(56);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
  await mic.click();
  await expect(page.getByRole('combobox', { name: 'Search name, area or work' })).toHaveValue(HEARD);
});

test('Create post: Speak is the widest tile; the text box has Speak to type', async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page);
  await page.goto('/ustaad/create');
  const tile = await heightOf(page, /^Speak$/);
  const camera = await heightOf(page, 'Take photo');
  expect(tile.width).toBeGreaterThan(camera.width * 1.5);
  await page.getByText('More: write, poll, link, PDF', { exact: true }).click();
  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await page.getByRole('button', { name: /^Speak, Write about it/ }).click();
  await expect(page.getByRole('textbox', { name: 'Write about it' })).toHaveValue(HEARD);
});

test('no speech-to-text in this browser: Speak puts the cursor in the box and says to use the keyboard mic', async ({
  page,
}) => {
  await noSpeech(page);
  await signIn(page);
  await page.goto('/ustaad/jobs/new');
  await page.getByRole('button', { name: /^Speak, About the job/ }).click();
  await expect(page.getByRole('textbox', { name: 'About the job' })).toBeFocused();
  await expect(page.getByText('This browser cannot write what you say.', { exact: false })).toBeVisible();
  // Where the screen already has the big voice-note recorder, no second Speak button is shown.
  await page.goto('/ustaad/ask/new');
  await expect(page.getByRole('button', { name: 'Record voice note' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Speak,/ })).toHaveCount(0);
});

test('keyboard: Speak is reachable and works with Enter; no axe violations on the voice screens', async ({
  page,
}) => {
  await fakeSpeech(page);
  await signIn(page);
  for (const path of ['/ustaad/ask/new', '/ustaad/jobs/new', '/ustaad/discover', '/ustaad/create']) {
    await page.goto(path);
    await expect(page.getByRole('button', { name: /^Speak/ }).first()).toBeVisible();
    // Let entry fades finish: axe measures colours mid-animation otherwise.
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(r.violations.map((v) => `${path}: ${v.id}`)).toEqual([]);
  }
  await page.goto('/ustaad/jobs/new');
  const speak = page.getByRole('button', { name: /^Speak, About the job/ });
  await speak.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'About the job' })).toHaveValue(HEARD);
  await expect(speak).toBeFocused();
});
