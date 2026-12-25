/** Admin → Notifications → Campaigns, worked out without React (founder 2026-12-25; spec 08): `lib/admin-campaigns-view.ts`. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_REASONS,
  CAMPAIGN_STATUSES,
  campaignTemplateKeys,
} from '@mechdost/shared/whatsapp-campaign';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { campaignMessage } from '@mechdost/shared/whatsapp-meta';
import { MESSAGES } from '../e2e/state-audit/api-mode/campaigns-fixtures';
import { latinOffenders } from './hindi-allowlist';
import {
  campaignButtons,
  importCommand,
  messageLanguages,
  messagePrice,
  metaStatusKey,
  readDays,
  readPace,
  whyOf,
} from '@/lib/admin-campaigns-view';

const buttons = (
  status: (typeof CAMPAIGN_STATUSES)[number],
  startProblems: Parameters<typeof campaignButtons>[0]['startProblems'] = [],
  audience: 'imported_list' | 'consenting_customers' = 'imported_list',
) => campaignButtons({ status, startProblems, audience });

describe('the buttons of a campaign', () => {
  it('have one main step each, and never Start while something is in the way', () => {
    expect(buttons('ready').main).toBe('start');
    expect(buttons('ready', ['template_not_approved']).main).toBeNull();
    // Only the test is missing: it is the next step.
    expect(buttons('ready', ['not_tested'])).toEqual({ main: 'test', others: ['stop'] });
    expect(buttons('ready', ['not_tested', 'template_not_approved']).main).toBeNull();
    expect(buttons('paused').main).toBe('resume');
    expect(buttons('paused', ['template_not_approved']).main).toBeNull();
    expect(buttons('sending').main).toBe('pause');
    // The list of customers is one press; an imported one comes from the command line.
    expect(buttons('draft', ['no_list'], 'consenting_customers').main).toBe('build');
    expect(buttons('draft', ['no_list']).main).toBeNull();
  });

  it('an ended campaign has none; every other can be tried and ended', () => {
    for (const status of CAMPAIGN_STATUSES) {
      const ended = status === 'done' || status === 'stopped';
      expect(buttons(status).others, status).toEqual(ended ? [] : ['test', 'stop']);
      if (ended) expect(buttons(status).main).toBeNull();
    }
  });
});

describe('words', () => {
  it('every reason, state and button has its words in both languages', () => {
    for (const words of [en.adminCampaigns, hi.adminCampaigns] as Record<string, string>[]) {
      for (const reason of CAMPAIGN_REASONS) expect(words[`reason_${reason}`], reason).toBeTruthy();
      for (const status of CAMPAIGN_STATUSES) expect(words[`status_${status}`], status).toBeTruthy();
      for (const what of ['build', 'start', 'pause', 'resume', 'stop', 'test'])
        for (const kind of ['action', 'does', 'sure', 'yes', 'done'])
          expect(words[`${kind}_${what}`], `${kind}_${what}`).toBeTruthy();
    }
    expect(Object.keys(hi.adminCampaigns)).toEqual(Object.keys(en.adminCampaigns));
  });

  it('a code we know has words, another keeps its number so that it can be looked up', () => {
    expect(whyOf('meta_131026')).toEqual({ key: 'why_meta_131026' });
    expect(whyOf('meta_131999')).toEqual({ key: 'why_code', code: '131999' });
    expect(whyOf('bad_image')).toEqual({ key: 'why_other', code: 'bad_image' });
    expect(metaStatusKey('approved')).toBe('meta_approved');
    expect(metaStatusKey('in_appeal')).toBe('meta_pending');
  });

  it('shows the language of the list first, and Meta’s price with its four decimals', () => {
    const text = { image: null, body: 'x', footer: 'STOP', button: null };
    const both = { en: text, hi: text };
    expect(messageLanguages({ audience: 'imported_list', language: 'hi', message: both })).toEqual([
      'hi',
      'en',
    ]);
    expect(messageLanguages({ audience: 'consenting_customers', language: 'hi', message: both })).toEqual([
      'en',
      'hi',
    ]);
    // The invite to mechanics exists in Hindi only.
    const hindi = { en: null, hi: text };
    expect(messageLanguages({ audience: 'imported_list', language: 'hi', message: hindi })).toEqual(['hi']);
    expect(messagePrice(86_310)).toBe('₹0.8631');
    expect(messagePrice(100_000)).toBe('₹1.00');
  });
});

describe('size, hours and days', () => {
  const read = (over: object) =>
    readPace({ batch: '150', from: '10', to: '19', skip: '', ...over }, { min: 10, max: 250 });

  it('reads what fits', () => {
    expect(read({ skip: ' 2027-02-01, 2027-01-26 2027-01-26' })).toEqual({
      ok: true,
      pace: { batchSize: 150, windowFromHour: 10, windowToHour: 19, skipDates: ['2027-01-26', '2027-02-01'] },
    });
  });

  it('says which field is wrong', () => {
    for (const batch of ['9', '251', '', '1e2', '-5', '12.5'])
      expect(read({ batch }), batch).toEqual({ ok: false, problem: 'err_batch' });
    expect(read({ from: '19' })).toEqual({ ok: false, problem: 'err_hours' });
    for (const skip of ['26-01-2027', '2027-02-30', 'tomorrow'])
      expect(read({ skip }), skip).toEqual({ ok: false, problem: 'err_skip' });
    expect(readDays('')).toEqual([]);
  });
});

describe('the import command', () => {
  const campaign = {
    key: 'mechanic-invite-1',
    title: '$(rm) "x"',
    consentNote: 'They “gave” them; `x` %PATH% !!\n--apply',
  };

  it('names the campaign and nothing anybody typed (security review 2026-12-25)', () => {
    expect(importCommand(campaign.key)).toBe(
      'pnpm db:outreach:import --campaign mechanic-invite-1 --file "C:/mechdost-lists/list.csv" --phone-column "Mobile Number" --staff-phone +91XXXXXXXXXX',
    );
    // The screen hands over the name alone: there is no way in for a title or a note.
    const screen = readFileSync('src/components/portal/admin-campaigns/campaign-view.tsx', 'utf8');
    expect(screen.match(/importCommand\([^)]*\)/gu)).toEqual(['importCommand(c.key)']);
  });

  it('a name with odd characters gives no command at all', () => {
    for (const key of [
      '',
      'Invite',
      'a b c',
      'abc;rm',
      'abc$(x)',
      'abc"',
      'abc”',
      'abc\ndef',
      'abc%x%',
      '--apply',
      'नाम-1',
    ])
      expect(importCommand(key), key).toBeNull();
  });
});

describe('nothing English on the Hindi screen (hard rule 10)', () => {
  it('neither in our words nor in the Hindi message', () => {
    for (const [key, text] of Object.entries(hi.adminCampaigns))
      expect(
        latinOffenders(
          text
            .replace(/\{(\w+), plural, one \{([^}]*)\} other \{([^}]*)\}\}/gu, '$2 $3')
            .replace(/\{\w+\}/gu, ''),
        ),
        key,
      ).toEqual([]);
    for (const key of campaignTemplateKeys()) {
      const m = campaignMessage(key, 'hi', {});
      expect(latinOffenders([m?.body, m?.footer, m?.button?.label].join('\n')), key).toEqual([]);
    }
  });
});

describe('the pretend data of the browser tests', () => {
  it('shows the messages that go out, word for word', () => {
    for (const [key, message] of [
      ['outreach.mechanic_invite', MESSAGES.invite],
      ['offer.launch', MESSAGES.launch],
    ] as const)
      expect(message, key).toEqual({
        en: campaignMessage(key, 'en', {}),
        hi: campaignMessage(key, 'hi', {}),
      });
  });
});
