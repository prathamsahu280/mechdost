import { describe, expect, it } from 'vitest';
import { beginsWithStop, classifyOptMessage } from '../src/whatsapp-optout';

const STOP_NOTIFICATIONS = [
  // English
  'STOP NOTIFICATIONS',
  'stop notifications',
  'Stop notification',
  'stop updates',
  'please stop notifications',
  'Stop notifications please!',
  'stop the notifications.',
  'stop all notifications',
  'turn off notifications',
  'stop notifcations',
  '  Stop   Notifications  ',
  // Hinglish
  'notifications band karo',
  'notification band kar do',
  'updates band karo',
  'Notifications band karo please',
  'notification bandh karo',
  'band karo notifications',
  // Hindi
  'नोटिफिकेशन बंद करो',
  'नोटिफ़िकेशन बंद करो',
  'सूचनाएँ बंद करें',
  'सूचनाएं बंद करें',
  'अपडेट बंद करो',
  'नोटिफिकेशन बंद कर दो।',
  'नोटिफिकेशन बन्द करो',
];

const START_NOTIFICATIONS = [
  'START NOTIFICATIONS',
  'start notifications',
  'start notification',
  'start updates',
  'turn on notifications',
  'please start notifications!',
  'notifications chalu karo',
  'notification chalu kar do',
  'updates shuru karo',
  'नोटिफिकेशन चालू करो',
  'नोटिफिकेशन शुरू करो',
  'अपडेट चालू करो',
  'सूचनाएँ चालू करें',
];

const BARE_STOP = [
  'STOP',
  'stop',
  'Stop.',
  'unsubscribe',
  'UNSUBSCRIBE!',
  'band karo',
  'Band kar do',
  'बंद करो',
  'बंद करें',
  'stop it',
  'opt out',
];

const NOT_A_COMMAND = [
  'stop, galat part bheja',
  'engine band ho gaya',
  'horn band karo',
  'light chalu nahi ho rahi',
  'bike start nahi ho rahi',
  'start',
  'chalu karo',
  'चालू करो',
  'hi',
  'mera order kahan hai',
  // The identity question is the assistant's, never an opt-out word (review 2026-12-16 B1)
  'are you a bot?',
  'is this a bot',
  'kya aap bot ho',
  'आप कौन हैं',
  'who are you',
  'wiper motor band ho gaya hai',
  'इंजन बंद हो गया',
  'हॉर्न बंद करो',
  'लाइट चालू नहीं हो रही',
  'stop sending me the wrong part',
  'I want to stop my order',
  'please start my order',
  'updates on my order?',
  'notifications kab aayenge',
  '',
];

describe('classifyOptMessage', () => {
  it.each(STOP_NOTIFICATIONS)('"%s" turns updates off', (t) => {
    expect(classifyOptMessage(t)).toBe('stop_notifications');
  });
  it.each(START_NOTIFICATIONS)('"%s" turns updates on', (t) => {
    expect(classifyOptMessage(t)).toBe('start_notifications');
  });
  it.each(BARE_STOP)('"%s" ends offers and invites, and nothing else', (t) => {
    expect(classifyOptMessage(t)).toBe('bare_stop');
  });
  it.each(NOT_A_COMMAND)('"%s" is an ordinary message', (t) => {
    expect(classifyOptMessage(t)).toBeNull();
  });
  it('is stable for very long text', () => {
    expect(classifyOptMessage('stop '.repeat(2000))).toBeNull();
  });
});

/** Review 2026-12-25: common ways to write it, all of them once read as ordinary messages. */
const ENDS_OFFERS = [
  'स्टॉप',
  'स्टाप',
  'STOP करो',
  'stop karo',
  'stop kar do',
  'stop bhai',
  'stop sir',
  'STOP STOP',
  'Stop stop stop!!',
  'स्टॉप करो भाई',
  'stop msg',
  'message band karo',
  'msg band kar do',
  'मैसेज बंद करो',
  'संदेश बंद करो',
  'सन्देश बन्द करें',
  'मैसेज मत भेजो',
  'message mat bhejo',
  'mat bhejo',
  'मत भेजो',
  'बंद करो भाई',
  'stop offers',
  'stop promotions',
  'ऑफ़र बंद करो',
  'offers nahi chahiye',
  'मैसेज नहीं चाहिए',
  'sms band kar do sir',
  'please stop sending me messages',
  'no more messages',
];
/** Said by somebody no campaign wrote to: about an order, a part, a lamp. */
const ORDINARY = [
  'stop sign kaha milega',
  'stop, galat part bheja',
  'horn band karo',
  'band',
  'बंद है क्या',
  'dukaan band hai kya',
  'gaadi band ho gayi',
  'battery nahi chahiye',
  'brake pad mat bhejo kal bhejna',
  'mat karo',
  'offer kya hai',
  'message bhejo',
  'bus stop ke paas',
  'nahi chahiye',
];

describe('the ways people write STOP', () => {
  it.each(ENDS_OFFERS)('"%s" ends offers and invites', (t) => {
    expect(classifyOptMessage(t)).toBe('bare_stop');
  });
  it.each(ORDINARY)('"%s" from an ordinary customer is an ordinary message', (t) => {
    expect(classifyOptMessage(t)).toBeNull();
  });
  it.each(['stop notifications bhai', 'please stop updates sir', 'नोटिफिकेशन बंद करो भाई'])(
    '"%s" still turns everything off (founder 2026-12-16)',
    (t) => {
      expect(classifyOptMessage(t)).toBe('stop_notifications');
    },
  );
});

describe('the wider rule for an answer to a campaign', () => {
  it.each([
    'stop, galat part bheja',
    'stop yaar kaun ho',
    'band karo ye sab',
    'बंद करो ये सब',
    'mat karo',
    'Stop it please now',
  ])('"%s" is a stop there', (t) => {
    expect(beginsWithStop(t)).toBe(true);
  });
  it.each([
    'meri gaadi stop ho gayi',
    'kaise judna hai',
    'stop sign kaha milega mujhe aaj raat ko',
    'ha',
    '',
    'no',
  ])('"%s" is not, also there', (t) => {
    expect(beginsWithStop(t)).toBe(false);
  });
});
