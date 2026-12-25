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

describe('the second review (2026-12-25)', () => {
  // The first has the invisible joiner some Hindi keyboards put in.
  it.each([
    'स्\u200dटॉप',
    'ＳＴＯＰ',
    'S.T.O.P',
    's t o p',
    'S.T.O.P. please',
    'message mat karo',
    'msg mat karo',
    'मैसेज मत करो',
    'मत करो मैसेज',
    'dont message me',
    "Don't message me again",
    'do not send messages',
    'do not send me any more messages',
    'message rok do',
    'मैसेज रोक दो',
    'mera number hatao',
    'मेरा नंबर हटा दो',
    'remove my number',
    'delete my number from your list',
    'remove me from your list',
  ])('"%s" stops offers for everybody', (text) => {
    expect(classifyOptMessage(text)).toBe('bare_stop');
  });

  it.each([
    'ruko',
    'रुको',
    'mat bhejo',
    'मत भेजो',
    'rok do',
    'रोक दो',
    'nahi chahiye',
    'mujhe nahi chahiye',
    'नहीं चाहिए',
  ])('"%s" is about an order from most people, and a stop only from a reader of a campaign', (text) => {
    expect(classifyOptMessage(text)).toBeNull();
    expect(beginsWithStop(text)).toBe(true);
  });

  it.each([
    'stopper rod milega kya',
    'nahi chahiye ye wala, dusra bhejo',
    'order mat bhejo',
    'dont send',
    'battery nahi chahiye',
    'message aaya nahi',
    'mera number badalna hai',
    'number plate hatao',
    'delete me',
    'offer band hai kya',
    'light band karo',
  ])('"%s" is no stop at all', (text) => {
    expect(classifyOptMessage(text)).toBeNull();
    expect(beginsWithStop(text)).toBe(false);
  });

  it.each([
    'START OFFERS',
    'start offers please',
    'offers chalu karo',
    'offer on karo',
    'ऑफ़र चालू',
    'ऑफ़र चालू करो',
    'चालू करो ऑफ़र',
    'resume invitations',
  ])('"%s" brings offers back', (text) => {
    expect(classifyOptMessage(text)).toBe('start_offers');
  });

  it.each(['offers', 'koi offer chalu hai kya', 'start', 'offer kab start hoga', 'ऑफ़र क्या है'])(
    '"%s" is a question, not a choice',
    (text) => {
      expect(classifyOptMessage(text)).toBeNull();
    },
  );

  it('notifications stay a choice of their own', () => {
    expect(classifyOptMessage('START NOTIFICATIONS')).toBe('start_notifications');
    expect(classifyOptMessage('updates mat bhejo')).toBeNull();
  });
});
