/**
 * WhatsApp campaigns (founder 2026-12-25; spec 10 "Campaigns"): the pure rules. Who may be written to, when a batch may go, what Meta's
 * codes mean for the whole campaign, and what a number in a spreadsheet looks like.
 */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ActorNotAllowedError, IllegalTransitionError } from '../src/state/machine';
import { waCampaignMachine } from '../src/state/wa-campaign';
import {
  NO_DAILY_LIMIT,
  campaignPlan,
  isUnknownOutcome,
  tooManyStopped,
  CAMPAIGN_BATCH_GAP_MS,
  CAMPAIGN_PILOT_MAX,
  CAMPAIGN_STATUSES,
  batchSizeFor,
  dailyAllowance,
  campaignAlarm,
  campaignCostPaise,
  campaignImageUrl,
  campaignTemplate,
  campaignTemplateKeys,
  campaignWindowOpen,
  metaActionFor,
  nextBatchAt,
  readMobile,
  readPhoneColumn,
  recipientReason,
  roomUnderLimit,
  spreadMs,
  tooManyFailed,
  type CampaignWindow,
} from '../src/whatsapp-campaign';
import { KNOWN_LINKS, linkKey } from '../src/tracked-links';
import {
  WHATSAPP_TEMPLATES,
  whatsAppEventsFor,
  whatsAppParamProblem,
  whatsAppTemplateLanguageFor,
  whatsAppTemplateLanguages,
} from '../src/whatsapp';
import { campaignLinkTags, campaignMessage } from '../src/whatsapp-meta';

/** An instant from an Indian wall clock. */
const ist = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`);
const WINDOW: CampaignWindow = { fromHour: 10, toHour: 19, skipDates: ['2026-12-31'] };

describe('campaign states', () => {
  it('goes draft, ready, sending, done, and pauses and resumes in between', () => {
    waCampaignMachine.assert('draft', 'ready', 'system');
    waCampaignMachine.assert('ready', 'sending', 'admin');
    waCampaignMachine.assert('sending', 'paused', 'system');
    waCampaignMachine.assert('sending', 'paused', 'admin');
    waCampaignMachine.assert('paused', 'sending', 'admin');
    waCampaignMachine.assert('sending', 'done', 'system');
  });

  it('only a person starts or resumes: no job can begin to send', () => {
    expect(() => {
      waCampaignMachine.assert('ready', 'sending', 'system');
    }).toThrow(ActorNotAllowedError);
    expect(() => {
      waCampaignMachine.assert('paused', 'sending', 'system');
    }).toThrow(ActorNotAllowedError);
  });

  it('a draft without a list cannot start, and an ended campaign never moves again', () => {
    expect(() => {
      waCampaignMachine.assert('draft', 'sending', 'admin');
    }).toThrow(IllegalTransitionError);
    for (const ended of ['done', 'stopped'] as const)
      for (const to of CAMPAIGN_STATUSES) expect(waCampaignMachine.can(ended, to)).toBe(false);
  });

  it('can be ended from every open state', () => {
    for (const from of ['draft', 'ready', 'sending', 'paused'] as const)
      expect(waCampaignMachine.canActor(from, 'stopped', 'admin')).toBe(true);
  });
});

describe('when a batch may go', () => {
  it('is open from the first hour up to the last one, by the Indian clock', () => {
    expect(campaignWindowOpen(ist('2026-12-26', '09:59'), WINDOW)).toBe(false);
    expect(campaignWindowOpen(ist('2026-12-26', '10:00'), WINDOW)).toBe(true);
    expect(campaignWindowOpen(ist('2026-12-26', '18:59'), WINDOW)).toBe(true);
    expect(campaignWindowOpen(ist('2026-12-26', '19:00'), WINDOW)).toBe(false);
  });

  it('is never open in the quiet hours, whatever the campaign says', () => {
    const all: CampaignWindow = { fromHour: 0, toHour: 24, skipDates: [] };
    expect(campaignWindowOpen(ist('2026-12-26', '08:59'), all)).toBe(false);
    expect(campaignWindowOpen(ist('2026-12-26', '21:00'), all)).toBe(false);
    expect(campaignWindowOpen(ist('2026-12-26', '20:59'), all)).toBe(true);
  });

  it('is closed the whole Indian day staff left out', () => {
    expect(campaignWindowOpen(ist('2026-12-31', '12:00'), WINDOW)).toBe(false);
    expect(campaignWindowOpen(ist('2027-01-01', '12:00'), WINDOW)).toBe(true);
  });

  it('the next batch waits an hour, for the window and past a left-out day', () => {
    const at = ist('2026-12-26', '12:00');
    expect(nextBatchAt(at, { lastBatchAt: null, window: WINDOW })).toEqual(at);
    expect(nextBatchAt(at, { lastBatchAt: ist('2026-12-26', '11:30'), window: WINDOW })).toEqual(
      ist('2026-12-26', '12:30'),
    );
    // 18:30 + 1 h is after the window: tomorrow 10:00.
    expect(
      nextBatchAt(ist('2026-12-26', '18:40'), { lastBatchAt: ist('2026-12-26', '18:30'), window: WINDOW }),
    ).toEqual(ist('2026-12-27', '10:00'));
    expect(nextBatchAt(ist('2026-12-30', '19:30'), { lastBatchAt: null, window: WINDOW })).toEqual(
      ist('2027-01-01', '10:00'),
    );
  });

  it('spreads a batch over most of the hour, but never past the end of the window', () => {
    expect(spreadMs(ist('2026-12-26', '12:00'), WINDOW)).toBe(50 * 60_000);
    expect(spreadMs(ist('2026-12-26', '18:40'), WINDOW)).toBe(18 * 60_000);
    // Too little time left for a batch: none is started.
    expect(spreadMs(ist('2026-12-26', '18:55'), WINDOW)).toBe(0);
    expect(CAMPAIGN_BATCH_GAP_MS).toBe(3_600_000);
  });
});

describe('how many go in a batch', () => {
  it('the first batch is a pilot of at most 50', () => {
    const free = { left: 400, allowance: 1_400, room: 1_400, window: { fromHour: 10, toHour: 19 } };
    expect(batchSizeFor({ ...free, batches: 0, batchSize: 150 })).toBe(CAMPAIGN_PILOT_MAX);
    expect(batchSizeFor({ ...free, batches: 0, batchSize: 20 })).toBe(20);
    expect(batchSizeFor({ ...free, batches: 1, batchSize: 150 })).toBe(150);
  });

  it("leaves room under Meta's daily limit for order messages", () => {
    // 70 % of 2,000 is 1,400; 1,300 people were already written to today.
    expect(roomUnderLimit({ tierLimit: 2_000, percent: 70, recipients24h: 1_300 })).toBe(100);
    expect(roomUnderLimit({ tierLimit: 250, percent: 70, recipients24h: 400 })).toBe(0);
    expect(dailyAllowance(250, 70)).toBe(175);
  });

  it('pauses above the failed share, not at it, counted on the whole batch', () => {
    expect(tooManyFailed({ judged: 50, failed: 4, percent: 8 })).toBe(false);
    expect(tooManyFailed({ judged: 50, failed: 5, percent: 8 })).toBe(true);
    expect(tooManyFailed({ judged: 150, failed: 12, percent: 8 })).toBe(false);
    expect(tooManyFailed({ judged: 150, failed: 13, percent: 8 })).toBe(true);
    expect(tooManyFailed({ judged: 0, failed: 0, percent: 8 })).toBe(false);
  });

  it('the cost is whole paise, from a price in thousandths of a paisa', () => {
    expect(campaignCostPaise(1_711, 86_310)).toBe(147_676);
    expect(campaignCostPaise(0, 86_310)).toBe(0);
  });
});

describe("what Meta's codes mean for the campaign", () => {
  it('a template Meta paused or disabled ends it', () => {
    expect(metaActionFor('meta_132015')).toEqual({ kind: 'stop', reason: 'template_paused' });
    expect(metaActionFor('provider_132016')).toEqual({ kind: 'stop', reason: 'template_disabled' });
  });

  it('a rate limit, a policy or account problem and a wrong template pause it', () => {
    for (const code of [4, 80007, 130429, 131048, 131064])
      expect(metaActionFor(`meta_${String(code)}`), String(code)).toEqual({
        kind: 'pause',
        reason: 'meta_rate_limit',
      });
    for (const code of [368, 131031, 130497, 132007])
      expect(metaActionFor(`provider_${String(code)}`), String(code)).toEqual({
        kind: 'pause',
        reason: 'meta_policy',
      });
    for (const code of [3, 10, 190, 200, 299, 33, 131005, 131042, 131045, 131057, 131063, 133010])
      expect(metaActionFor(`meta_${String(code)}`), String(code)).toEqual({
        kind: 'pause',
        reason: 'meta_account',
      });
    for (const code of [
      'meta_132000',
      'meta_132001',
      'meta_132012',
      'meta_100',
      'bad_image',
      'bad_param_when',
    ])
      expect(metaActionFor(code), code).toEqual({ kind: 'pause', reason: 'template_error' });
  });

  it('somebody who stopped marketing messages has opted out', () => {
    expect(metaActionFor('meta_131050')).toEqual({ kind: 'opted_out' });
  });

  it('a problem of one number is only that: not on WhatsApp, their own limit, a passing error', () => {
    for (const code of [
      'meta_131026',
      'provider_131049',
      'meta_130472',
      'meta_131056',
      'meta_131000',
      'network',
    ])
      expect(metaActionFor(code), code).toBeNull();
    expect(metaActionFor(null)).toBeNull();
  });

  it('one reason per cause, whether Meta said it at once or later', () => {
    expect(recipientReason('provider_131026')).toBe('meta_131026');
    expect(recipientReason('meta_131026')).toBe('meta_131026');
    expect(recipientReason('send_timeout')).toBe('send_unknown');
    expect(recipientReason('network')).toBe('send_unknown');
    // Nothing free-form is ever stored as a reason.
    expect(recipientReason('call +919876543210')).toBe('other');
    expect(recipientReason(null)).toBe('other');
  });
});

describe('news about our account', () => {
  it('a restriction, a violation or a ban stops every campaign; a lifted ban and other news do not', () => {
    for (const event of ['ACCOUNT_RESTRICTION', 'ACCOUNT_VIOLATION', 'ACCOUNT_DELETED'])
      expect(campaignAlarm('account_update', { event })).toEqual({
        reason: 'account_restricted',
        code: event.toLowerCase(),
      });
    for (const banState of ['DISABLE', 'SCHEDULE_FOR_DISABLE'])
      expect(campaignAlarm('account_update', { event: 'DISABLED_UPDATE', banState })?.reason).toBe(
        'account_restricted',
      );
    expect(campaignAlarm('account_update', { event: 'DISABLED_UPDATE', banState: 'REINSTATE' })).toBeNull();
    expect(campaignAlarm('account_update', { event: 'VOLUME_BASED_PRICING_TIER_UPDATE' })).toBeNull();
    expect(campaignAlarm('messages', { event: 'ACCOUNT_VIOLATION' })).toBeNull();
  });

  it('a flagged number or a lower limit is a drop, a better one is not', () => {
    const quality = (news: Parameters<typeof campaignAlarm>[1]) =>
      campaignAlarm('phone_number_quality_update', news);
    expect(quality({ event: 'FLAGGED', currentLimit: 'TIER_10K' })?.code).toBe('flagged');
    expect(quality({ event: 'DOWNGRADE' })?.reason).toBe('quality_drop');
    expect(quality({ event: 'X', oldLimit: 'TIER_10K', currentLimit: 'TIER_2K' })?.code).toBe(
      'limit_lowered',
    );
    expect(quality({ event: 'X', oldLimit: 'TIER_2K', currentLimit: 'TIER_10K' })).toBeNull();
    expect(quality({ event: 'THROUGHPUT_UPGRADE', currentLimit: 'TIER_UNLIMITED' })).toBeNull();
    expect(quality({ event: 'ONBOARDING', currentLimit: 'TIER_NOT_SET', oldLimit: 'TIER_250' })).toBeNull();
  });
});

describe('numbers in a spreadsheet', () => {
  it.each([
    '9876543210',
    ' 98765 43210 ',
    '98765-43210',
    '98765.43210',
    '(98765) 43210',
    '98765\u201343210',
    '09876543210',
    '0 98765 43210',
    '919876543210',
    '91 98765 43210',
    '91-09876543210',
    '+91 98765 43210',
    '+91-98765-43210',
    '(+91) 98765 43210',
    '0091 9876543210',
    '\u202a+91 98765 43210\u202c',
    '9876543210.0',
    '9876543210 / 0771-2234567',
    '0771-2234567, 9876543210',
    '0771 2234567 or 98765 43210',
  ])('reads the mobile number in "%s"', (raw) => {
    expect(readMobile(raw)).toBe('+919876543210');
  });

  /**
   * Ordinary mobile numbers of the 7 series, plain, with a 0 and with gaps: behind the digits of an area code they go on with 0, 1, 8 or 9.
   * An earlier rule left all of them out for "771", "788" or "7752" alone.
   */
  it.each([
    ['7718234567', '7718234567'],
    ['7710234567', '7710234567'],
    ['7889234567', '7889234567'],
    ['7880123456', '7880123456'],
    ['7752012345', '7752012345'],
    ['7744912345', '7744912345'],
    ['7725812345', '7725812345'],
    ['7898123456', '7898123456'],
    ['7974123456', '7974123456'],
    ['7000123456', '7000123456'],
    ['7223912345', '7223912345'],
    ['077188 34567', '7718834567'],
    ['+91 77529 12345', '7752912345'],
    ['7752 912345', '7752912345'],
    ['8103456789', '8103456789'],
    ['8103 456789', '8103456789'],
    ['08103456789', '8103456789'],
    ['8319234567', '8319234567'],
    ['6263456789', '6263456789'],
    ['9876 543210', '9876543210'],
    ['0 9876 543 210', '9876543210'],
  ])('reads "%s" as a mobile number', (raw, national) => {
    expect(readMobile(raw)).toBe(`+91${national}`);
    expect(readPhoneColumn([['Mobile'], [raw]], 'Mobile')).toMatchObject({
      phones: [`+91${national}`],
      malformed: 0,
      landlines: { area_code: 0, written: 0 },
    });
  });

  // Landlines of Raipur (771), Durg (788), Bilaspur (7752) and Rajnandgaon (7744), in every way they are written.
  it.each([
    '0771 2234567',
    '0771-2234567',
    '0771.2234567',
    '0771 - 2234567',
    '0771\u20132234567',
    '0771\u00a02234567',
    '(0771) 2234567',
    '(0771)2234567',
    '0771 22 34567',
    '0-771-2234567',
    '07712234567',
    '771 2234567',
    '771-2234567',
    '7712234567',
    '7714012345',
    '7716612345',
    '+91 771 2234567',
    '+91-771-2234567',
    '+91 (0771) 2234567',
    '+91 (0) 771 2234567',
    '+917712234567',
    '+9107712234567',
    '91 771 2234567',
    '91-0771-2234567',
    '917712234567',
    '0091 771 2234567',
    '00917712234567',
    '0788-2223344',
    '7882223344',
    '7884061234',
    '07752-412345',
    '7752 412345',
    '7752.412345',
    '+91 7752 412345',
    '(07752) 412345',
    '7752412345',
    '7752226688',
    '77524 12345',
    '7744224455',
    '7752712345',
  ])('leaves "%s" out: an area code of the state, then a landline digit', (raw) => {
    expect(readMobile(raw)).toBeNull();
    expect(readPhoneColumn([['Mobile'], [raw]], 'Mobile')).toMatchObject({
      ok: true,
      phones: [],
      rows: 1,
      malformed: 0,
      landlines: { area_code: 1, written: 0 },
    });
  });

  it.each(['0712 2234567', '0674-2234567', '(0755) 4012345', '080 22345678', '+91 (0) 712 2234567'])(
    'leaves "%s" out: written like a landline of another state',
    (raw) => {
      expect(readPhoneColumn([['Mobile'], [raw]], 'Mobile')).toMatchObject({
        phones: [],
        landlines: { area_code: 0, written: 1 },
      });
    },
  );

  it.each([
    '987654321',
    '98765432101',
    '9.87654E+09',
    '5876543210',
    '2234567',
    'n/a',
    '+1 415 555 0100',
    '98765+43210',
    'Ravi 9876543210',
  ])('refuses "%s" as malformed: cut, damaged, foreign or with words', (raw) => {
    expect(readMobile(raw)).toBeNull();
    expect(readPhoneColumn([['Mobile'], [raw]], 'Mobile')).toMatchObject({
      malformed: 1,
      landlines: { area_code: 0, written: 0 },
    });
  });

  it('a number that reads like a landline counts only when a person says so, and never with a 0 or a gap', () => {
    const sheet = [
      ['Mobile'],
      ['7752412345'],
      ['77524 12345'],
      ['07752412345'],
      ['7752 412345'],
      ['9876543210'],
    ];
    expect(readPhoneColumn(sheet, 'Mobile')).toMatchObject({
      phones: ['+919876543210'],
      landlines: { area_code: 4, written: 0 },
    });
    expect(readPhoneColumn(sheet, 'Mobile', { plainOk: true })).toMatchObject({
      phones: ['+917752412345', '+919876543210'],
      landlines: { area_code: 2, written: 0 },
      duplicate: 1,
    });
  });

  it('finds the column by its name, under a title row, and counts what it leaves out', () => {
    const read = readPhoneColumn(
      [
        ['MECHANIC DETAILS'],
        ['S.No', 'Name', 'Mobile Number'],
        ['1', 'A', '9876543210'],
        ['2', 'B', '+91 98765 43210'],
        ['3', 'C', '12345'],
        ['4', 'D', ''],
        ['5', 'E', '9123456780'],
        ['6', 'F', '0771 2234567'],
      ],
      'mobile number',
    );
    expect(read).toEqual({
      ok: true,
      phones: ['+919876543210', '+919123456780'],
      rows: 6,
      blank: 1,
      malformed: 1,
      landlines: { area_code: 1, written: 0 },
      duplicate: 1,
    });
    expect(readPhoneColumn([['Name', 'Phone']], 'Mobile Number')).toEqual({ ok: false });
  });
});

describe('templates a campaign may send', () => {
  it('are marked in the catalogue: marketing, a fixed button, values that hold for everybody', () => {
    expect(Object.fromEntries(campaignTemplateKeys().map((key) => [key, campaignTemplate(key)]))).toEqual({
      'outreach.mechanic_form_left': {
        audiences: [],
        once: 'mechanic_form',
        image: 'outreach/mechanic-form',
      },
      'outreach.mechanic_invite': {
        audiences: ['imported_list'],
        once: 'mechanic_invite',
        image: 'outreach/mechanic-network',
      },
      // Three short invites, in the same group: nobody gets two of them.
      'outreach.mechanic_invite_ask': {
        audiences: ['imported_list'],
        once: 'mechanic_invite',
        image: 'outreach/mechanic-ask',
      },
      'outreach.mechanic_invite_name': {
        audiences: ['imported_list'],
        once: 'mechanic_invite',
        image: 'outreach/mechanic-name',
      },
      'outreach.mechanic_invite_inside': {
        audiences: ['imported_list'],
        once: 'mechanic_invite',
        image: 'outreach/mechanic-inside',
      },
      // One offer under two pictures: one group, so nobody gets both.
      'offer.launch': {
        audiences: ['consenting_customers'],
        once: 'launch_offer',
        onlyBefore: 'first_order',
        image: 'offers/launch',
      },
      'offer.launch_parts': {
        audiences: ['consenting_customers'],
        once: 'launch_offer',
        onlyBefore: 'first_order',
        image: 'offers/launch-parts',
      },
    });
    for (const key of campaignTemplateKeys()) {
      const t = WHATSAPP_TEMPLATES[key];
      expect(t.category, key).toBe('marketing');
      expect('urlParam' in t, key).toBe(false);
      expect((t.params as readonly string[]).includes('name'), key).toBe(false);
      // "Your account is made" is false for a list: this one is sent by itself to one person, never by a campaign staff start.
      if (key === 'outreach.mechanic_form_left') expect(campaignTemplate(key)?.audiences, key).toEqual([]);
      else expect(campaignTemplate(key)?.audiences.length, key).toBeGreaterThan(0);
    }
  });

  it('an order update, a cart reminder or a welcome can never be a campaign', () => {
    for (const key of [
      'order.confirmed',
      'cart.reminder',
      'alert.price_drop',
      'account.welcome',
      'nothing.here',
    ])
      expect(campaignTemplate(key), key).toBeNull();
  });

  it('go to nobody in a language they do not have', () => {
    expect(whatsAppTemplateLanguageFor('offer.launch', 'en')).toBe('en');
    expect(whatsAppTemplateLanguageFor('offer.launch', 'hi')).toBe('hi');
    for (const key of campaignTemplateKeys())
      for (const own of ['en', 'hi', 'fr'])
        expect(whatsAppTemplateLanguages(key), `${key} ${own}`).toContain(
          whatsAppTemplateLanguageFor(key, own),
        );
  });

  it('have their picture in the repository, for every language', () => {
    for (const key of campaignTemplateKeys())
      for (const language of whatsAppTemplateLanguages(key)) {
        const image = campaignTemplate(key)?.image ?? '';
        expect(
          existsSync(
            new URL(
              `../../../apps/web/public${new URL(campaignImageUrl(image, language)).pathname}`,
              import.meta.url,
            ),
          ),
          `${key} ${language}`,
        ).toBe(true);
      }
  });

  it('carry the same link tags in both languages, and we know the link by name', () => {
    const known = new Set(KNOWN_LINKS.map(linkKey));
    for (const key of campaignTemplateKeys()) {
      const tags = campaignLinkTags(key);
      expect(tags, key).not.toBeNull();
      if (tags) expect(known.has(linkKey(tags)), key).toBe(true);
    }
  });

  it('say how to stop in every language, and show the message as it is sent', () => {
    for (const key of campaignTemplateKeys())
      for (const locale of whatsAppTemplateLanguages(key)) {
        const m = campaignMessage(key, locale, {});
        expect(m?.footer, `${key} ${locale}`).toMatch(/STOP/u);
        expect(m?.body.length, `${key} ${locale}`).toBeGreaterThan(20);
        expect(m?.button?.url, `${key} ${locale}`).toMatch(/^https:\/\/mechdost\.com\//u);
      }
    expect(whatsAppParamProblem('₹100')).toBeNull();
  });

  it("are not listed among the updates a partner's switch silences", () => {
    for (const key of campaignTemplateKeys()) {
      expect(whatsAppEventsFor('partner')).not.toContain(key);
      expect(whatsAppEventsFor('customer')).not.toContain(key);
    }
  });
});

describe('what nobody knows, and what stops everything (review 2026-12-25)', () => {
  it('any fault of Meta itself is an unknown outcome of a send, never a reason to send again', () => {
    for (const code of ['500', '502', '503', '504', '1', '2', '131000', '131016', '133004'])
      expect(isUnknownOutcome(`meta_${code}`), code).toBe(true);
    for (const code of [
      'meta_131026',
      'meta_429',
      'meta_130429',
      'meta_5',
      'meta_50012',
      'optout_key_missing',
    ])
      expect(isUnknownOutcome(code), code).toBe(false);
    // In a receipt the same code means that it failed for certain.
    expect(isUnknownOutcome('provider_131000')).toBe(false);
    expect(recipientReason('provider_131000')).toBe('meta_131000');
    expect(recipientReason('meta_504')).toBe('send_unknown');
  });

  it('a refused access and a picture Meta cannot fetch are wrong for everybody', () => {
    for (const code of ['meta_0', 'meta_401', 'meta_403'])
      expect(metaActionFor(code), code).toEqual({ kind: 'pause', reason: 'meta_account' });
    for (const code of ['meta_131053', 'provider_131053', 'template_language'])
      expect(metaActionFor(code), code).toEqual({ kind: 'pause', reason: 'template_error' });
  });

  it('130403 means that WE blocked the person: one failed message, no stop of theirs', () => {
    expect(metaActionFor('provider_130403')).toBeNull();
    expect(metaActionFor('provider_131050')).toEqual({ kind: 'opted_out' });
  });

  it('a handful is never judged: two of twenty say nothing (second review)', () => {
    expect(tooManyFailed({ judged: 20, failed: 20, percent: 8 })).toBe(false);
    expect(tooManyStopped({ judged: 24, stopped: 5, percent: 5 })).toBe(false);
    expect(tooManyFailed({ judged: 25, failed: 3, percent: 8 })).toBe(true);
    expect(tooManyStopped({ judged: 25, stopped: 2, percent: 5 })).toBe(true);
    expect(tooManyFailed({ judged: 100, failed: 8, percent: 8 })).toBe(false);
  });

  it('more than five in a hundred who say stop is too many', () => {
    expect(tooManyStopped({ judged: 50, stopped: 2, percent: 5 })).toBe(false);
    expect(tooManyStopped({ judged: 50, stopped: 3, percent: 5 })).toBe(true);
    expect(tooManyStopped({ judged: 0, stopped: 0, percent: 5 })).toBe(false);
  });
});

describe('the size of a batch under Meta’s daily limit', () => {
  const window = { fromHour: 10, toHour: 19 };
  const size = (over: Partial<Parameters<typeof batchSizeFor>[0]> = {}) =>
    batchSizeFor({ batches: 3, batchSize: 150, left: 1_000, allowance: 175, room: 175, window, ...over });

  it('spreads what a day allows over its hours; what the campaign asks for is only the most', () => {
    expect(size()).toBe(20);
    expect(size({ allowance: 1_400, room: 1_400 })).toBe(150);
    expect(size({ allowance: NO_DAILY_LIMIT, room: NO_DAILY_LIMIT })).toBe(150);
    expect(size({ batchSize: 15 })).toBe(15);
    // The pilot is the pilot, also at the lowest limit.
    expect(size({ batches: 0 })).toBe(50);
  });

  it('never takes more than there is room for, and waits for a proper batch', () => {
    expect(size({ room: 12 })).toBe(12);
    expect(size({ room: 9 })).toBe(0);
    expect(size({ room: 0 })).toBe(0);
    expect(size({ room: 3, left: 3 })).toBe(3);
  });
});

describe('how many days a list takes', () => {
  const window = { fromHour: 10, toHour: 19, skipDates: [] as string[] };
  const plan = (over: Partial<Parameters<typeof campaignPlan>[1]> = {}, now = '2026-12-26T09:00:00+05:30') =>
    campaignPlan(new Date(now), {
      left: 1_711,
      batches: 0,
      batchSize: 150,
      window,
      tierLimit: 250,
      percent: 70,
      others24h: 0,
      campaigns24h: 0,
      lastDay: '2027-01-05',
      ...over,
    });

  it('at the lowest limit of Meta 1,711 people take eleven days: the last 24 hours count, not the day', () => {
    expect(plan()).toEqual({ perDay: 175, days: 11, until: '2027-01-05', unreached: 0 });
    // A day later it is too late for some, two days later for more.
    expect(plan({}, '2026-12-27T10:00:00+05:30')).toMatchObject({ until: '2027-01-06', unreached: 106 });
    expect(plan({}, '2026-12-28T09:00:00+05:30')).toMatchObject({ until: '2027-01-07', unreached: 262 });
  });

  it('order updates take their part of the limit, and what campaigns sent today still counts', () => {
    // The review played 40 order updates a day through the real batches: 329 people were never reached.
    expect(plan({ others24h: 40 })).toEqual({ perDay: 135, days: 14, until: '2027-01-08', unreached: 343 });
    expect(plan({ campaigns24h: 150, batches: 9 })).toMatchObject({ days: 12, unreached: 41 });
    expect(plan({ others24h: 175 })).toEqual({ perDay: 0, days: null, until: null, unreached: 1_711 });
    expect(plan({ others24h: 40, lastDay: null })).toMatchObject({ days: 14, unreached: 0 });
  });

  it('with room the hours decide; a day left out, or an evening start, moves the end', () => {
    expect(plan({ tierLimit: 2_000 })).toEqual({ perDay: 1_350, days: 2, until: '2026-12-27', unreached: 0 });
    expect(plan({ tierLimit: NO_DAILY_LIMIT }).perDay).toBe(1_350);
    expect(plan({ tierLimit: 2_000 }, '2026-12-26T20:00:00+05:30').until).toBe('2026-12-28');
    expect(plan({ tierLimit: 2_000, window: { ...window, skipDates: ['2026-12-27'] } }).until).toBe(
      '2026-12-28',
    );
  });

  it('says nothing when Meta did not tell its limit', () => {
    expect(plan({ tierLimit: null })).toEqual({ perDay: null, days: null, until: null, unreached: null });
    expect(plan({ left: 0 })).toMatchObject({ days: 0, until: null });
  });
});
