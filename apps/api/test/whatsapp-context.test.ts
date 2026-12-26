/**
 * What we last sent a person (founder 2026-12-26: "the assistant should have proper context"; spec 18 "What we last sent"):
 * the template goes to the model as data, short answers to the mechanic invite are answered in code, and another
 * business's automatic greeting is left alone. The cases are those seen live that day (shop names invented).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from '@mechdost/db/testing';
import { events } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { WHATSAPP_TEMPLATES, type WhatsAppTemplateKey } from '@mechdost/shared/whatsapp';
import { classifyOptMessage } from '@mechdost/shared/whatsapp-optout';
import { isAutoGreeting } from '../src/assistant/auto-greeting';
import { AssistantUnavailableError } from '../src/assistant/provider';
import { readInviteAnswer } from '../src/assistant/invite-reply';
import { describeTemplate, lastSentContext } from '../src/assistant/last-sent';
import { setLogSink } from '../src/logger';
import { harness, setting } from './wa-voice-harness';

const logs: string[] = [];
let n = 0;
const GREETING =
  'Thank you for contacting Speed Riders Service Sport! Please let us know how we can help you.';
const SECRET_VALUE = 'ZXQ9SECRET';

beforeAll(async () => {
  await setting('whatsapp.ai_autoreply', true);
  await setting('whatsapp.ai_autoreply_test_numbers', []);
  await setting('whatsapp.ai_sales_mode', true);
  await setting('whatsapp.ai_voice', true);
  setLogSink((line) => logs.push(line));
}, 240_000);
afterAll(() => {
  setLogSink((line) => process.stdout.write(`${line}\n`));
});

type H = Awaited<ReturnType<typeof harness>>;
async function sentTo(
  h: H,
  phone: string,
  templateKey: WhatsAppTemplateKey = 'outreach.mechanic_invite',
  hoursAgo = 2,
  locale: 'en' | 'hi' = 'hi',
) {
  n += 1;
  await h.db.insert(s.notificationOutbox).values({
    dedupeKey: `ctx-test-${String(n)}-${phone}`,
    channel: 'whatsapp',
    recipient: `+${phone}`,
    templateKey,
    locale,
    status: 'sent',
    sentAt: new Date(Date.now() - hoursAgo * 3_600_000),
    payload: { code: SECRET_VALUE, name: SECRET_VALUE, otp: SECRET_VALUE, amount: SECRET_VALUE },
  });
}
const button = (h: H) => h.sent.at(-1)!.extra as { label: string; url: string } | undefined;
const JOIN =
  '/partners/apply/mechanic?utm_source=whatsapp&utm_medium=bot&utm_campaign=mechanic-invite&utm_content=reply';
const eventsNamed = async (h: H, name: string) => h.db.select().from(events).where(eq(events.event, name));

describe('reading a short answer to the invite', () => {
  it.each([
    ['Yes', 'yes', null],
    ['ok', 'yes', null],
    ['OK sir', 'yes', null],
    ['interested', 'yes', 'en'],
    ['How to join?', 'yes', 'en'],
    ['how', 'yes', 'en'],
    ['kaise judna hai', 'yes', 'hinglish'],
    ['join', 'yes', null],
    ['haan', 'yes', 'hinglish'],
    ['हाँ', 'yes', 'hi'],
    ['जी', 'yes', 'hi'],
    ['कैसे जुड़ना है', 'yes', 'hi'],
    ['no', 'no', null],
    ['not interested', 'no', 'en'],
    ['nahi', 'no', 'hinglish'],
    ['नहीं चाहिए', 'no', 'hi'],
  ])('%s', (text, answer, language) => {
    expect(readInviteAnswer(text)).toEqual({ answer, language });
  });

  it.each([
    'yes exide battery chahiye',
    'ok what is the price',
    'haan meri Swift ka clutch plate',
    'mera order kab aayega',
    'kaise ho',
    'how much',
    'stop',
    'chahiye',
    '👍',
    '',
  ])('leaves "%s" to the normal path', (text) => {
    expect(readInviteAnswer(text)).toBeNull();
  });
});

describe("another business's automatic greeting", () => {
  it.each([
    GREETING,
    "Welcome to Sharma Motors! We'll get back to you.",
    'Hello, thank you for contacting Sharma Auto Parts. How can we help you?',
    'धन्यवाद हमसे संपर्क करने के लिए',
    'हमसे संपर्क करने के लिए धन्यवाद। हम जल्द ही आपको जवाब देंगे।',
    '*Verma Garage* से संपर्क करने के लिए धन्यवाद! बताएं हम आपकी कैसे मदद कर सकते हैं?',
    'Thank you for your message.\nOur timing is 9 am to 8 pm.',
  ])('knows "%s"', (text) => {
    expect(isAutoGreeting(text)).toBe(true);
  });

  it.each([
    'Thank you for contacting us. Do you have an Exide battery?',
    'Thank you for contacting us, what is the price of 10W-30',
    'Thank you for contacting Sharma Auto. I want to join',
    'Welcome to our shop! Clutch plate chahiye',
    'thank you',
    'धन्यवाद',
    'Yes',
    'Please let us know how we can help you.',
  ])('does not take "%s"', (text) => {
    expect(isAutoGreeting(text)).toBe(false);
  });
});

describe('what the model is told', () => {
  it('describes every template from the catalogue, never with a value in it', () => {
    for (const key of Object.keys(WHATSAPP_TEMPLATES) as WhatsAppTemplateKey[]) {
      for (const locale of ['en', 'hi'] as const) {
        const d = describeTemplate(key, locale);
        expect(d.body.length, key).toBeGreaterThan(0);
        expect(d.body.length, key).toBeLessThanOrEqual(300);
        const block = lastSentContext({ templateKey: key, locale, sentAt: new Date() }, new Date());
        expect(block, key).not.toContain('{{');
      }
    }
  });

  it('carries the last template as data, without any payload value, and the cached prefix is unchanged', async () => {
    const h = await harness();
    const plain = h.phone();
    await h.say(plain, 'mera order kab aayega');
    const told = h.phone();
    await sentTo(h, told, 'order.out_for_delivery', 3, 'en');
    await h.say(told, 'mera order kab aayega');
    expect(h.model.calls).toHaveLength(2);
    expect(h.model.calls[1]!.system).toBe(h.model.calls[0]!.system);
    expect(h.model.seen(0)).not.toContain('last message MechDost sent');
    expect(h.model.seen(1)).toContain('last message MechDost sent');
    expect(h.model.seen(1)).not.toContain(SECRET_VALUE);
    // An earlier turn is replayed as it was: the block goes with the new message only.
    await h.say(told, 'aur kab tak');
    const messages = h.model.calls[2]!.messages;
    expect(JSON.stringify(messages.slice(0, -1))).not.toContain('last message MechDost sent');
    expect(JSON.stringify(messages.at(-1))).toContain('last message MechDost sent');
  });

  it('nothing older than 72 hours, and "yes" after another message keeps the old behaviour', async () => {
    const h = await harness();
    const old = h.phone();
    await sentTo(h, old, 'outreach.mechanic_invite', 73);
    await h.say(old, 'Yes');
    expect(h.model.calls).toHaveLength(1);
    expect(h.model.seen()).not.toContain('last message MechDost sent');
    const other = h.phone();
    await sentTo(h, other, 'outreach.mechanic_invite', 30);
    await sentTo(h, other, 'order.confirmed', 1);
    await h.say(other, 'Yes');
    expect(h.model.calls).toHaveLength(2);
    expect(h.sent.at(-1)!.body).not.toContain('mechanic-invite');
  });
});

const WRITTEN =
  'Bilkul! Ustaad Adda mechanics ka apna network hai, judna free hai. Niche se form bhar dijiye.';
const down = () => new AssistantUnavailableError('timeout');
const lastProps = async (h: H) => (await eventsNamed(h, 'whatsapp_invite_answered')).at(-1)!.props;

describe('answers to the mechanic invite, written by the model', () => {
  it('gives the model the invite, the facts and the rules; the button and link come from code', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.model.text = WRITTEN;
    const before = logs.length;
    await h.say(from, 'kaise judna hai');
    const seen = h.model.seen(0);
    // Not the "they declined" sales rule, which would tell the model the opposite of the invite notes.
    expect(seen).not.toContain('sales: off');
    expect(seen).toContain('last message MechDost sent this person');
    expect(seen).toContain('sent about 2 hours ago');
    expect(seen).toContain('its goal: that they apply to join Ustaad Adda');
    expect(seen).toContain('has a MechDost account: no; mechanic application: none');
    expect(seen).toContain('joining is free');
    expect(seen).toContain('there is no offer or discount to mention');
    // The model never typed a link, and the words are its own.
    expect(h.sent[0]!.body).toBe(`${WRITTEN}\nhttps://mechdost.com/hi${JOIN}`);
    expect(button(h)).toEqual({ label: 'Abhi judein', url: `https://mechdost.com/hi${JOIN}` });
    expect(logs.slice(before).join('\n')).not.toContain('assistant_outgoing_fixed');
    expect(await lastProps(h)).toEqual({ answer: 'join', style: 'hinglish', source: 'model', problem: null });
  });

  it('"Yes" then "kitna lagega?": both written by the model, with the conversation so far', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.model.text = 'बढ़िया! नीचे से फ़ॉर्म भर दें।';
    await h.say(from, 'Yes');
    expect(button(h)?.label).toBe('अभी जुड़ें');
    h.model.text = 'कुछ नहीं, जुड़ना मुफ़्त है।';
    await h.say(from, 'कितना लगेगा?');
    expect(h.model.seen()).toContain('बढ़िया! नीचे से फ़ॉर्म भर दें।');
    expect(h.sent[1]!.body).toBe(`कुछ नहीं, जुड़ना मुफ़्त है।\nhttps://mechdost.com/hi${JOIN}`);
    expect(h.sent[1]!.body).not.toMatch(/utm_content=signup/u);
  });

  it('"Yes" to the Hindi invite is answered in Hindi: the word itself shows no language', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.model.text = 'बढ़िया, नीचे से फ़ॉर्म भर दें।';
    await h.say(from, 'Yes');
    expect(h.model.seen(0)).toContain('write this reply in simple Hindi');
    expect((await lastProps(h)) as object).toMatchObject({ style: 'hi', source: 'model' });
  });

  it('an English question gets the English page', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.model.text = 'Joining is free. Fill the short form and our team checks it.';
    await h.say(from, 'how to join');
    expect(button(h)).toEqual({ label: 'Join now', url: `https://mechdost.com${JOIN}` });
  });

  it('"no thanks": the model answers, no link, nobody is opted out', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    const stops = (await eventsNamed(h, 'wa_marketing_stopped')).length;
    h.model.text = 'Koi baat nahi. Offers nahi chahiye to STOP likhkar bhej dijiye.';
    await h.say(from, 'nahi chahiye');
    expect(h.sent[0]!.body).toBe(h.model.text);
    expect(button(h)).toBeUndefined();
    expect(classifyOptMessage('nahi chahiye')).toBeNull();
    expect(await eventsNamed(h, 'wa_marketing_stopped')).toHaveLength(stops);
  });

  it.each([
    ['number', 'Joining costs just Rs 49. Fill the form.'],
    ['offer', 'Join today and get a discount on every part. Fill the form.'],
    ['earnings', 'Join and earn more every month. Fill the form.'],
    ['link', 'Fill the form at mechdost.in today.'],
    ['link', 'Join here: https://evil.example/join'],
  ])('an invented %s is refused and the fixed words go out', async (problem, written) => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.model.text = written;
    await h.say(from, 'how to join');
    expect(h.sent[0]!.body).toContain('Joining is free. Fill in the short form');
    expect(h.sent[0]!.body).not.toContain('Rs ');
    expect(button(h)?.url).toBe(`https://mechdost.com${JOIN}`);
    expect(await lastProps(h)).toEqual({ answer: 'join', style: 'en', source: 'fixed', problem });
  });

  it('a "no" whose reply forgets STOP falls back to the line that has it', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.model.text = 'Theek hai.';
    await h.say(from, 'nahi');
    expect(h.sent[0]!.body).toContain('STOP likhkar');
    expect(button(h)).toBeUndefined();
  });

  it.each([
    ['Yes', 'उस्ताद अड्डा', 'अभी जुड़ें'],
    ['how to join', 'Joining is free', 'Join now'],
    ['kaise judna hai', 'Judna free hai', 'Abhi judein'],
  ])('model down, "%s": the fixed words and the button, no ticket', async (text, words, label) => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.model.fail = down();
    const tickets = (await h.db.select().from(s.supportTickets)).length;
    const before = logs.length;
    await h.say(from, text);
    expect(h.sent[0]!.body).toContain(words);
    expect(button(h)?.label).toBe(label);
    expect(await h.db.select().from(s.supportTickets)).toHaveLength(tickets);
    expect(logs.slice(before).join('\n')).not.toContain('assistant_outgoing_fixed');
    expect((await lastProps(h)) as object).toMatchObject({ source: 'fixed', problem: 'unavailable' });
  });

  it('the guarantees are for the invite only: another question keeps its normal answer, digits and all', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.model.text = 'A refund reaches you in 5 to 7 days.';
    await h.say(from, 'refund kitne din me aata hai?');
    expect(h.sent[0]!.body).toContain('5 to 7 days');
    expect(h.sent[0]!.body).not.toContain('mechanic-invite');
    h.model.text = 'Theek hai.';
    await h.say(from, 'ok thanks');
    expect(h.sent[1]!.body).toBe('Theek hai.');
    expect(button(h)).toBeUndefined();
  });

  it('an unrelated answer that only mentions the network is never swapped for the pitch', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.model.text = 'A refund takes 5 to 7 days. Ustaad Adda join karna ho to bataiye.';
    await h.say(from, 'refund kitne din me aata hai?');
    expect(h.sent[0]!.body).toContain('5 to 7 days');
    expect(h.sent[0]!.body).not.toContain('mechanic-invite');
  });

  it('a model that stays down gets the fixed words once, then the normal course', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.model.fail = down();
    await h.say(from, 'join');
    await h.say(from, 'join');
    expect(h.sent[0]!.body).toContain('mechanic-invite');
    expect(h.sent[1]!.body).not.toContain('mechanic-invite');
    expect(button(h)).toBeUndefined();
  });

  it('a part question after the invite goes the normal way', async () => {
    const h = await harness();
    for (const text of [
      'yes exide battery chahiye',
      'Splendor ka clutch plate hai?',
      'क्लच प्लेट का रेट क्या है',
    ]) {
      const from = h.phone();
      await sentTo(h, from);
      await h.say(from, text);
      expect(h.sent.at(-1)!.body, text).not.toContain('utm_campaign=mechanic-invite');
    }
    expect(h.model.seen()).toContain('last message MechDost sent');
    expect(h.model.seen()).not.toContain('what you may say about Ustaad Adda');
  });

  it('an account without the mechanic form gets the join link and never "create an account"', async () => {
    const h = await harness();
    const registered = h.phone();
    await h.db.insert(s.users).values({
      firebaseUid: `fb-ctx-${registered}`,
      phone: `+${registered}`,
      phoneVerifiedAt: new Date(),
    });
    await sentTo(h, registered);
    h.model.text = WRITTEN;
    await h.say(registered, 'kaise judna hai');
    const seen = h.model.seen();
    expect(seen).toContain('has a MechDost account: yes; mechanic application: none');
    expect(seen).toContain('only the short mechanic form is left');
    expect(seen).not.toContain('do not tell them to join');
    expect(seen).not.toContain('sales: off');
    expect(h.sent[0]!.body).toBe(`${WRITTEN}\nhttps://mechdost.com/hi${JOIN}`);
    expect(button(h)?.url).toBe(`https://mechdost.com/hi${JOIN}`);
  });

  it('"ok" to the "one step left" reminder is an answer about joining too', async () => {
    const h = await harness();
    const registered = h.phone();
    await h.db.insert(s.users).values({
      firebaseUid: `fb-ctx-${registered}`,
      phone: `+${registered}`,
      phoneVerifiedAt: new Date(),
    });
    await sentTo(h, registered, 'outreach.mechanic_form_left');
    h.model.text = WRITTEN;
    await h.say(registered, 'ok');
    expect(h.model.seen()).toContain('only the short mechanic form is left');
    expect(button(h)?.url).toBe(`https://mechdost.com/hi${JOIN}`);
  });

  it('an approved mechanic gets no join link; a waiting applicant is told the application is with us', async () => {
    const h = await harness();
    const approved = h.phone();
    await h.db.insert(s.partnerApplications).values({
      code: `PA-RPR-2026-${approved.slice(-6)}`,
      kind: 'mechanic',
      name: 'Raju',
      phone: `+${approved}`,
      pincode: '492001',
      status: 'approved',
      consentAt: new Date(),
    });
    await sentTo(h, approved);
    await h.say(approved, 'Yes');
    expect(h.model.seen()).toContain('do not tell them to join');
    expect(h.sent[0]!.body).not.toContain('mechanic-invite');
    expect(button(h)).toBeUndefined();

    const applicant = h.phone();
    await h.db.insert(s.partnerApplications).values({
      code: `PA-RPR-2026-${applicant.slice(-6)}`,
      kind: 'mechanic',
      name: 'Raju',
      phone: `+${applicant}`,
      pincode: '492001',
      status: 'new',
      consentAt: new Date(),
    });
    await sentTo(h, applicant);
    h.model.fail = down();
    await h.say(applicant, 'haan');
    expect(h.model.seen()).toContain('mechanic application: sent, waiting for our team');
    expect(h.sent.at(-1)!.body).toContain('hamari team ke paas hai');
    expect(button(h)).toBeUndefined();
  });

  it('a spoken "haan, judna hai" gets the join link', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    h.heard.say = 'हाँ, जुड़ना है';
    h.model.text = 'बढ़िया, नीचे से फ़ॉर्म भर दें।';
    await h.voice(from);
    expect(h.sent[0]!.body.startsWith('🎤 "हाँ, जुड़ना है"\n')).toBe(true);
    expect(button(h)?.url).toBe(`https://mechdost.com/hi${JOIN}`);
  });

  it('hands the model the offer only while a first order offer runs, and lets its figures through', async () => {
    const h = await harness();
    await h.db.insert(s.coupons).values({
      code: 'CTXFIRST',
      kind: 'flat',
      value: 10_000,
      minSubtotalPaise: 200_000,
      startsAt: new Date(Date.now() - 86_400_000),
      firstOrderOnly: true,
      autoApply: true,
    });
    const from = h.phone();
    await sentTo(h, from);
    h.model.text = 'मुफ़्त है। साथ में पहले ₹2,000 के ऑर्डर पर ₹100 की छूट, 5 जनवरी 2027 तक।';
    await h.say(from, 'Yes');
    expect(h.model.seen()).toContain('offer running now');
    expect((await lastProps(h)) as object).toMatchObject({ source: 'model' });
    const other = h.phone();
    await sentTo(h, other);
    h.model.fail = down();
    await h.say(other, 'join');
    expect(h.sent[1]!.body).toContain('₹100 की छूट, 5 जनवरी 2027');
    await h.db
      .update(s.coupons)
      .set({ active: false, pausedReason: 'test' })
      .where(eq(s.coupons.code, 'CTXFIRST'));
  });
});

describe('greetings after a campaign', () => {
  it('is not answered, is counted by code, and makes no ticket', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    const tickets = (await h.db.select().from(s.supportTickets)).length;
    await h.say(from, GREETING);
    await h.say(from, 'धन्यवाद हमसे संपर्क करने के लिए');
    await h.tick();
    expect(h.sent).toHaveLength(0);
    expect(h.model.calls).toHaveLength(0);
    expect(await h.db.select().from(s.supportTickets)).toHaveLength(tickets);
    expect((await eventsNamed(h, 'whatsapp_auto_greeting_ignored')).at(-1)!.props).toEqual({
      template: 'outreach.mechanic_invite',
    });
    // The third message after the campaign is answered whatever it looks like.
    await h.say(from, GREETING);
    expect(h.sent).toHaveLength(1);
    expect(logs.join('\n')).not.toContain('Speed Riders');
  });

  it('the person who answers after their own greeting still gets the join link', async () => {
    const h = await harness();
    const from = h.phone();
    await sentTo(h, from);
    await h.say(from, GREETING);
    await h.say(from, 'Yes');
    expect(h.sent).toHaveLength(1);
    expect(button(h)?.url).toBe(`https://mechdost.com/hi${JOIN}`);
  });

  it('without a campaign, or with a question in it, it is answered as before', async () => {
    const h = await harness();
    await h.say(h.phone(), GREETING);
    expect(h.sent).toHaveLength(1);
    const from = h.phone();
    await sentTo(h, from);
    await h.say(from, 'Thank you for contacting us. Do you have an Exide battery?');
    expect(h.sent).toHaveLength(2);
  });
});
