/**
 * Staff WhatsApp alerts (founder 2026-12-10): the three templates pass Meta's offline checks in English and Hindi with a
 * Approve/Route quick reply before the View link, the words and replies exist in both languages, and every value that goes
 * into a parameter is one clean short line.
 */
import { describe, expect, it } from 'vitest';
import {
  alertWords,
  cleanParam,
  excerptShowsTriggers,
  fillWords,
  istWhen,
  itemsWord,
  phoneWord,
  rupeesWord,
  shopWord,
  staffReply,
  ustaadExcerptWord,
  ustaadLevelWord,
  ustaadNameWord,
  ustaadProofsWord,
  ustaadReasonWord,
} from '../src/staff-wa-words';
import {
  STAFF_WA_ACTION_CODE,
  STAFF_WA_EXCERPT_MAX,
  STAFF_WA_RESULTS,
  STAFF_WA_USTAAD_SETTING,
  replyKeyFor,
} from '../src/staff-wa';
import { OPERATIONAL_SETTINGS } from '../src/settings';
import { maskForStaffWhatsApp } from '../src/ustaad/moderation';
import {
  WHATSAPP_TEMPLATES,
  utilityTemplateProblem,
  whatsAppParamProblem,
  whatsAppSwitchKey,
} from '../src/whatsapp';
import { buildMetaTemplates, metaTemplateProblems, whatsAppBodyText } from '../src/whatsapp-meta';

const STAFF_KEYS = ['staff.application_new', 'staff.order_to_route', 'staff.order_back'] as const;

describe('staff alert templates', () => {
  it('are utility templates for staff alerts, each with an action', () => {
    for (const key of STAFF_KEYS) {
      expect(WHATSAPP_TEMPLATES[key]).toMatchObject({ category: 'utility', audience: 'staff_alert' });
      expect('action' in WHATSAPP_TEMPLATES[key]).toBe(true);
    }
  });

  it('pass the body checks (utility wording, placeholders) and the dry run in en and hi', () => {
    const built = buildMetaTemplates().filter((b) => (STAFF_KEYS as readonly string[]).includes(b.key));
    expect(built).toHaveLength(6);
    for (const b of built) {
      expect(metaTemplateProblems(b.payload), `${b.payload.name}/${b.payload.language}`).toEqual([]);
      const body = whatsAppBodyText(b.key, b.payload.language);
      expect(utilityTemplateProblem(body)).toBeNull();
      const buttons = b.payload.components.find((c) => c.type === 'BUTTONS');
      expect(buttons?.type === 'BUTTONS' && buttons.buttons.map((x) => x.type)).toEqual([
        'QUICK_REPLY',
        'URL',
      ]);
      expect(body.length).toBeLessThanOrEqual(1024);
    }
  });

  it('keep the quick-reply label static and short, and the View link on the admin pages', () => {
    for (const b of buildMetaTemplates().filter((x) => (STAFF_KEYS as readonly string[]).includes(x.key))) {
      const buttons = b.payload.components.find((c) => c.type === 'BUTTONS');
      if (buttons?.type !== 'BUTTONS') throw new Error('no buttons');
      const [reply, link] = buttons.buttons;
      expect(reply?.text.length).toBeLessThanOrEqual(25);
      expect(link?.type === 'URL' && link.url.startsWith('https://mechdost.com/admin/')).toBe(true);
    }
  });
});

describe('staff alert words', () => {
  it('have the same keys in English and Hindi', () => {
    const keys = (o: unknown): string[] =>
      Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
        typeof v === 'object' && v !== null ? keys(v).map((x) => `${k}.${x}`) : [k],
      );
    expect(keys(alertWords('hi')).sort()).toEqual(keys(alertWords('en')).sort());
    for (const result of STAFF_WA_RESULTS) {
      const key = replyKeyFor(result);
      if (!key) continue;
      expect(staffReply('en', key, { name: 'A', time: 't', shop: 's', minutes: 5 }).length).toBeGreaterThan(
        5,
      );
      expect(staffReply('hi', key, { name: 'A', time: 't', shop: 's', minutes: 5 })).not.toBe(
        staffReply('en', key, { name: 'A', time: 't', shop: 's', minutes: 5 }),
      );
    }
  });

  it('never put a full phone number, a newline or a long value into a parameter', () => {
    expect(phoneWord('en', '+919876543210')).toBe('ending 3210');
    expect(phoneWord('hi', '+919876543210')).toContain('3210');
    expect(phoneWord('en', '+919876543210')).not.toContain('98765');
    const messy = cleanParam(`Ravi\n\tSahu   ${'x'.repeat(100)}`);
    expect(messy.length).toBeLessThanOrEqual(60);
    expect(whatsAppParamProblem(messy)).toBeNull();
    expect(cleanParam('   ')).toBe('-');
  });

  it('never cuts an emoji in half when it shortens a value (a lone surrogate is rejected by Postgres jsonb)', () => {
    for (let at = 55; at <= 62; at += 1) {
      const cut = cleanParam(`${'a'.repeat(at)}😀tail${'b'.repeat(20)}`);
      expect(cut.length).toBeLessThanOrEqual(60);
      expect(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(cut)).toBe(false);
    }
  });

  it('format items, money, shop and time for staff', () => {
    expect(itemsWord('en', ['Exide battery'])).toBe('1 item: Exide battery');
    expect(itemsWord('en', ['A', 'B', 'C'])).toBe('3 items: A, B');
    expect(itemsWord('hi', ['A', 'B', 'C'])).toBe('3 आइटम: A, B');
    expect(rupeesWord(425_000)).toBe('₹4,250');
    expect(rupeesWord(425_050)).toBe('₹4,250.50');
    expect(shopWord('en', { name: 'Sharma Auto Parts', distanceKm: 2.4 })).toBe(
      'Sharma Auto Parts, 2.4 km away',
    );
    expect(shopWord('en', null)).toContain('View');
    expect(istWhen('en', new Date('2026-12-10T11:00:00Z'))).toMatch(/10 Dec/);
    expect(fillWords('a {x} {y}', { x: 1 })).toBe('a 1 {y}');
  });

  it('never answers a flood or a number we do not know', () => {
    expect(replyKeyFor('unknown_sender')).toBeNull();
    expect(replyKeyFor('rate_limited')).toBeNull();
    expect(replyKeyFor('bad_signature')).toBe('not_allowed');
  });
});

describe('Mechanic Network staff alerts (founder 2026-12-22)', () => {
  const USTAAD_KEYS = ['staff.ustaad_held_post', 'staff.ustaad_verification', 'staff.ustaad_appeal'] as const;

  it('are utility staff alerts that pass the offline Meta checks in en and hi', () => {
    const built = buildMetaTemplates().filter((b) => (USTAAD_KEYS as readonly string[]).includes(b.key));
    expect(built).toHaveLength(6);
    for (const b of built) {
      expect(WHATSAPP_TEMPLATES[b.key]).toMatchObject({ category: 'utility', audience: 'staff_alert' });
      expect(metaTemplateProblems(b.payload), `${b.payload.name}/${b.payload.language}`).toEqual([]);
      expect(utilityTemplateProblem(whatsAppBodyText(b.key, b.payload.language))).toBeNull();
    }
  });

  it('a held post has Publish and Remove quick replies before the console link; the others a link only', () => {
    for (const b of buildMetaTemplates().filter((x) => (USTAAD_KEYS as readonly string[]).includes(x.key))) {
      const buttons = b.payload.components.find((c) => c.type === 'BUTTONS');
      if (buttons?.type !== 'BUTTONS') throw new Error('no buttons');
      const types = buttons.buttons.map((x) => x.type);
      const link = buttons.buttons.at(-1);
      expect(link?.type).toBe('URL');
      if (b.key === 'staff.ustaad_held_post') {
        expect(types).toEqual(['QUICK_REPLY', 'QUICK_REPLY', 'URL']);
        expect(buttons.buttons.map((x) => x.text)).toEqual(
          b.payload.language === 'en'
            ? ['Publish', 'Remove', 'Open to review']
            : ['पब्लिश करें', 'हटाएँ', 'जाँच के लिए खोलें'],
        );
      } else expect(types).toEqual(['URL']);
    }
    expect(WHATSAPP_TEMPLATES['staff.ustaad_held_post']).toMatchObject({
      action: 'publish_held_post',
      action2: 'remove_held_post',
    });
  });

  it('the review links go through sign-in, encoded exactly once, in both languages (/admin hides itself from strangers)', () => {
    const urls = Object.fromEntries(
      buildMetaTemplates()
        .filter((x) => (USTAAD_KEYS as readonly string[]).includes(x.key))
        .map((b) => {
          const buttons = b.payload.components.find((c) => c.type === 'BUTTONS');
          const link = buttons?.type === 'BUTTONS' ? buttons.buttons.at(-1) : undefined;
          return [`${b.key}/${b.payload.language}`, link?.type === 'URL' ? link.url : null];
        }),
    );
    expect(urls).toEqual({
      'staff.ustaad_held_post/en': 'https://mechdost.com/login?next=%2Fadmin%2Fustaad%3Fsection%3Dholds',
      'staff.ustaad_held_post/hi':
        'https://mechdost.com/hi/login?next=%2Fhi%2Fadmin%2Fustaad%3Fsection%3Dholds',
      'staff.ustaad_verification/en': 'https://mechdost.com/login?next=%2Fadmin%2Fustaad%3Fsection%3Dverify',
      'staff.ustaad_verification/hi':
        'https://mechdost.com/hi/login?next=%2Fhi%2Fadmin%2Fustaad%3Fsection%3Dverify',
      'staff.ustaad_appeal/en': 'https://mechdost.com/login?next=%2Fadmin%2Fustaad%3Fsection%3Dappeals',
      'staff.ustaad_appeal/hi':
        'https://mechdost.com/hi/login?next=%2Fhi%2Fadmin%2Fustaad%3Fsection%3Dappeals',
    });
    // What the sign-in page reads back is the console section itself, and the body Meta gets keeps the encoding.
    for (const [key, url] of Object.entries(urls)) {
      const next = new URL(url ?? '').searchParams.get('next');
      expect(next).toMatch(
        key.endsWith('/hi') ? /^\/hi\/admin\/ustaad\?section=/ : /^\/admin\/ustaad\?section=/,
      );
      expect(JSON.stringify({ url })).toContain('%3Fsection%3D');
      expect(url).not.toContain('%25');
    }
  });

  describe('an excerpt that must show what the filter caught', () => {
    const none = { photos: 0, videos: 0, audio: 0, other: 0 };
    const lists = { banned: ['gandagi'], scamPhrases: ['registration fee'], linkDomains: [] };
    const far = 'badhiya kaam '.repeat(10);
    const check = (text: string, signals: string[], media = none) => {
      const excerpt = ustaadExcerptWord('en', text, media, lists);
      expect(excerpt.length).toBeLessThanOrEqual(STAFF_WA_EXCERPT_MAX);
      const hasMedia = media !== none;
      return { excerpt, ok: excerptShowsTriggers({ text, excerpt, hasMedia, signals, lists }) };
    };

    it('a catch beyond the first 60 letters moves the excerpt to it', () => {
      for (const media of [none, { ...none, photos: 2 }]) {
        const r = check(`${far}registration fee do ${far}`, ['scam_phrase'], media);
        expect(r.excerpt).toMatch(/^….*registration fee/);
        expect(r.ok).toBe(true);
      }
      expect(check(`registration fee do ${far}`, ['scam_phrase']).excerpt).toMatch(/^registration fee do/);
    });

    it('masked, hidden, repeated or unknown catches do not count as shown', () => {
      expect(check('paise bhejo ramesh@ybl pe', ['upi_id']).ok).toBe(false);
      expect(check('call 98765 43210', ['phone_number']).ok).toBe(false);
      expect(check(`registration fee ${far}gandagi`, ['scam_phrase', 'banned_word']).ok).toBe(false);
      expect(check(`gandagi ${far}gandagi`, ['banned_word']).ok).toBe(false);
      expect(check('registration fee do', []).ok).toBe(false);
      expect(check('registration fee do', ['scam_phrase', 'link']).ok).toBe(false);
      expect(
        excerptShowsTriggers({
          text: 'registration fee',
          excerpt: '',
          hasMedia: false,
          signals: ['scam_phrase'],
          lists,
        }),
      ).toBe(false);
    });

    it('a catch the cut splits, or a second one the cut splits, is not shown', () => {
      const lead = 'x'.repeat(46);
      expect(
        excerptShowsTriggers({
          text: `${lead} registration fee do`,
          excerpt: `${lead} registration…`,
          hasMedia: false,
          signals: ['scam_phrase'],
          lists,
        }),
      ).toBe(false);
      // The first one is readable, the second is cut in the middle of a word.
      expect(
        excerptShowsTriggers({
          text: 'registration fee do, phir registration fee aur',
          excerpt: 'registration fee do, phir registration fe…',
          hasMedia: false,
          signals: ['scam_phrase'],
          lists,
        }),
      ).toBe(false);
      // A link whose address is cut: staff would not see where it goes.
      const link = 'dekho https://bahut-lamba-naam.example.com/abc';
      const seen = (excerpt: string) =>
        excerptShowsTriggers({ text: link, excerpt, hasMedia: false, signals: ['link'], lists });
      expect(seen('dekho https://bahut-la…')).toBe(false);
      expect(seen(link)).toBe(true);
    });

    it('a very long post is still checked quickly', () => {
      const t0 = Date.now();
      const long = 'badhiya kaam '.repeat(400);
      expect(check(`registration fee ${long}`, ['scam_phrase']).ok).toBe(true);
      expect(check(`${long}registration fee`, ['scam_phrase']).ok).toBe(true);
      expect(check('registration fee '.repeat(300), ['scam_phrase']).ok).toBe(false);
      expect(Date.now() - t0).toBeLessThan(5_000);
    });

    it('a photo post held only because its author is new is judged by the photo', () => {
      expect(check('Clutch badla', ['new_account_media'], { ...none, photos: 1 }).ok).toBe(true);
      expect(check('', ['new_account_media'], { ...none, photos: 1 }).ok).toBe(true);
    });
  });

  it('the held-post excerpt masks phone numbers and e-mail addresses and fits one parameter', () => {
    const none = { photos: 0, videos: 0, audio: 0, other: 0 };
    const text = `Pehle 200 bhejo 9876543210@ybl pe, call 98765 43210 ya likho a.b@example.com ${'x'.repeat(80)}`;
    for (const locale of ['en', 'hi'] as const) {
      for (const media of [none, { ...none, photos: 2 }, { photos: 9, videos: 1, audio: 1, other: 1 }]) {
        const e = ustaadExcerptWord(locale, text, media);
        expect(e.length).toBeLessThanOrEqual(STAFF_WA_EXCERPT_MAX);
        expect(whatsAppParamProblem(e)).toBeNull();
        expect(e).not.toMatch(/98765|9876543210|example\.com/);
      }
    }
    expect(ustaadExcerptWord('en', null, none)).toBe('no text');
    expect(ustaadExcerptWord('en', 'Clutch badla', { ...none, photos: 1 })).toBe('Clutch badla (1 photo)');
    expect(ustaadExcerptWord('en', 'Clutch badla', { ...none, photos: 3 })).toBe('Clutch badla (3 photos)');
    expect(ustaadExcerptWord('hi', 'Clutch badla', { ...none, photos: 3 })).toBe('Clutch badla (3 फ़ोटो)');
    expect(ustaadExcerptWord('en', 'Engine', { ...none, videos: 1, photos: 2 })).toBe(
      'Engine (video, 2 photos)',
    );
    // The count survives a long text: only the words are cut.
    expect(ustaadExcerptWord('en', 'x'.repeat(200), { ...none, photos: 3 })).toMatch(/… \(3 photos\)$/);
  });

  it.each([
    ...[
      '9876543210',
      '98765 43210',
      '98765  43210',
      '९८७६५  ४३२१०',
      '98765.43210',
      '(98765) 43210',
      '98765 - 43210',
      '98765/43210',
      '987-654-3210',
      '+91 (98765) 43-210',
      '+91-98765-43210',
      '0091 98765 43210',
      '919876543210',
      '09876543210',
      '9.8.7.6.5.4.3.2.1.0',
      '98765 ..... 43210',
      '0771 - 234 5678',
      '98765\n\n43210',
    ].map((n) => [n, '[phone]'] as const),
    ...[
      '1234 5678 9012',
      '90/90-18 100/90-18',
      '94109-12000',
      '2018 2019 2020 2021',
      '9180 9190 9200',
      '65000 75000',
      '8500, 9500, 10500',
    ].map((n) => [n, '[number]'] as const),
  ])('no long number reaches a staff phone, in the text or in the name: %j becomes %s', (number, word) => {
    for (const out of [
      ustaadExcerptWord('en', `call ${number} now`, { photos: 0, videos: 0, audio: 0, other: 0 }),
      ustaadNameWord(`Raju ${number}`),
    ]) {
      expect(out).toContain(word);
      expect(out).not.toMatch(/[0-9०-९]/);
    }
  });

  it('a mention keeps the word before it; "(at)" and "(dot)" are read as written', () => {
    expect(maskForStaffWhatsApp('shabash bhai @ramesh kaam badhiya')).toBe(
      'shabash bhai @ramesh kaam badhiya',
    );
    expect(maskForStaffWhatsApp('bhejo ramesh @ybl pe')).toBe('bhejo [upi] pe');
    expect(maskForStaffWhatsApp('bhejo ramesh @ okaxis')).toBe('bhejo [upi]');
    expect(maskForStaffWhatsApp('bhejo ramesh (at) ybl pe')).toBe('bhejo [upi] pe');
    expect(maskForStaffWhatsApp('likho raju[at]gmail(dot)com')).toBe('likho [email]');
    expect(maskForStaffWhatsApp('tyre 90/90-18 chahiye')).toBe('tyre 90/90-18 chahiye');
  });

  it('UPI ids and number plates are masked too; ordinary words, prices and years stay', () => {
    expect(maskForStaffWhatsApp('bhejo ramesh@ybl pe')).toBe('bhejo [upi] pe');
    expect(maskForStaffWhatsApp('9876543210@ybl')).toBe('[upi]');
    expect(maskForStaffWhatsApp('likho a.b@example.co.in')).toBe('likho [email]');
    for (const plate of ['CG04AB1234', 'cg 04 ab 1234', 'CG-04-AB-1234', 'CG 04  AB.1234', '22 BH 1234 AA'])
      expect(maskForStaffWhatsApp(`gaadi ${plate} ki`)).toBe('gaadi [plate] ki');
    expect(ustaadNameWord('Raju ramesh@ybl')).toBe('Raju [upi]');
    expect(ustaadNameWord(null)).toBe('-');
    const plain = 'Swift 2018, 45000 km, clutch 1200 rupay';
    expect(maskForStaffWhatsApp(plain)).toBe(plain);
  });

  it('a cut never splits what a reader sees as one character', () => {
    const family = '👨‍👩‍👧';
    const cut = cleanParam(family.repeat(20));
    expect(cut.length).toBeLessThanOrEqual(60);
    expect(cut.replace('…', '').split(family).join('')).toBe('');
    // Devanagari: the vowel sign stays with its letter.
    expect(cleanParam('किकि', '-', 3)).toBe('कि…');
  });

  it('the photo version says exactly the same, with an image header, and has no switch of its own', () => {
    const [text, photo] = (['staff.ustaad_held_post', 'staff.ustaad_held_post_photo'] as const).map((key) =>
      buildMetaTemplates().filter((b) => b.key === key),
    );
    for (const i of [0, 1]) {
      const [a, b] = [text?.[i]?.payload, photo?.[i]?.payload];
      expect(b?.name).toBe('staff_ustaad_held_post_photo');
      expect(b?.components).toEqual([{ type: 'HEADER', format: 'IMAGE' }, ...(a?.components ?? [])]);
      expect(b ? metaTemplateProblems(b) : null).toEqual([]);
    }
    expect(whatsAppSwitchKey('staff.ustaad_held_post_photo')).toBe('staff.ustaad_held_post');
    expect(whatsAppSwitchKey('staff.ustaad_held_post')).toBe('staff.ustaad_held_post');
  });

  it('reason, level and proof words exist in both languages', () => {
    expect(ustaadReasonWord('en', 'job_scam')).toBe('a money ask or scam');
    expect(ustaadReasonWord('hi', 'unknown_code')).toBe('दूसरा कारण');
    expect(ustaadLevelWord('hi', 'pakka')).toBe('पक्का');
    expect(ustaadProofsWord('en', ['owner', 'certificate'])).toBe('workshop owner, certificate');
    expect(staffReply('hi', 'needs_view', { reason: 'media' })).toContain('फ़ोटो');
    expect(staffReply('en', 'published')).toContain('Published');
    expect(staffReply('hi', 'removed')).toContain('हटा');
  });

  it('every held-post action has a short token code and the ustaad kinds have a default-on setting', () => {
    expect(STAFF_WA_ACTION_CODE).toMatchObject({ publish_held_post: 'hp', remove_held_post: 'hr' });
    expect(new Set(Object.values(STAFF_WA_ACTION_CODE)).size).toBe(Object.keys(STAFF_WA_ACTION_CODE).length);
    for (const key of Object.values(STAFF_WA_USTAAD_SETTING))
      expect(OPERATIONAL_SETTINGS[key]).toMatchObject({ kind: 'boolean', default: true, globalOnly: true });
  });
});
