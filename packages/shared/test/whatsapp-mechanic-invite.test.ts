/** The invite to mechanics (founder 2026-12-25: picture A, Hindi only, with the launch offer in it): what goes to Meta, word for word. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../src/notify-templates/en.json';
import { KNOWN_LINKS } from '../src/tracked-links';
import { whatsAppTemplateLanguages, whatsAppTemplateOver } from '../src/whatsapp';
import { campaignImageUrl, metaActionFor } from '../src/whatsapp-campaign';
import { buildMetaTemplates, campaignMessage, metaTemplateProblems } from '../src/whatsapp-meta';

const KEY = 'outreach.mechanic_invite';
const BODY = `🙏 *नमस्ते उस्ताद, हम MechDost हैं, रायपुर से।*

आप गाड़ियाँ ठीक करते हैं, इसलिए यह न्योता आपके लिए है: उस्ताद अड्डा, छत्तीसगढ़ के मैकेनिकों का अपना नेटवर्क।

🎤 काम में अटकें तो माइक दबाकर उस्तादों से पूछें
🔧 अपना तजुर्बा दूसरे मैकेनिकों के साथ बाँटें
🏅 MechDost से सत्यापित हों, नाम बनाएँ

🏷️ लॉन्च ऑफ़र: पार्ट्स के पहले ऑर्डर पर ₹100 की छूट (₹2,000 या ज़्यादा पर, 5 जनवरी तक)

👇 जुड़ना मुफ़्त है, और मुफ़्त ही रहेगा। "अभी जुड़ें" दबाकर फ़ॉर्म भरें, हम जाँचकर आपको जोड़ते हैं।`;
const LINK =
  'https://mechdost.com/hi/partners/apply/mechanic?utm_source=whatsapp&utm_medium=message&utm_campaign=mechanic-invite';

describe('the invite to mechanics', () => {
  it('is one template in Hindi alone: picture, the approved words, how to stop, one link', () => {
    const built = buildMetaTemplates().filter((t) => t.key === KEY);
    expect(built.map((t) => t.payload)).toEqual([
      {
        name: 'mechanic_network_invite',
        language: 'hi',
        category: 'MARKETING',
        components: [
          { type: 'HEADER', format: 'IMAGE' },
          { type: 'BODY', text: BODY },
          { type: 'FOOTER', text: 'STOP लिखकर भेजें, फिर संदेश नहीं आएगा' },
          { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'अभी जुड़ें', url: LINK }] },
        ],
      },
    ]);
    expect(built.flatMap((t) => metaTemplateProblems(t.payload))).toEqual([]);
    // Meta's limits: 1,024 signs, 60 in the footer, 25 on the button.
    expect(BODY.length).toBeLessThanOrEqual(1024);
  });

  it('exists in no other language, and nobody made up an English text for it', () => {
    expect(whatsAppTemplateLanguages(KEY)).toEqual(['hi']);
    expect(whatsAppTemplateLanguages('order.confirmed')).toEqual(['en', 'hi']);
    expect(JSON.stringify(en.outreach)).toBe('{}');
    expect(campaignMessage(KEY, 'en', {})).toBeNull();
    expect(campaignMessage(KEY, 'hi', {})).toMatchObject({ body: BODY, button: { url: LINK } });
  });

  it('has its picture on our own site: a PNG of 1200 x 628', () => {
    const url = new URL(campaignImageUrl('outreach/mechanic-network', 'hi'));
    expect(url.href).toBe('https://mechdost.com/wa/outreach/mechanic-network-hi.png');
    expect(campaignMessage(KEY, 'hi', {})?.image).toBe(url.href);
    const file = `../../apps/web/public${url.pathname}`;
    expect(existsSync(file)).toBe(true);
    const png = readFileSync(file);
    expect([png.toString('latin1', 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
      'PNG',
      1200,
      628,
    ]);
    // Meta takes 5 MB at most.
    expect(png.length).toBeLessThan(5_000_000);
  });

  it('names an offer that ends: refused from 6 January 2027 on, India time', () => {
    expect(whatsAppTemplateOver(KEY, new Date('2027-01-05T23:59:59+05:30'))).toBe(false);
    expect(whatsAppTemplateOver(KEY, new Date('2027-01-06T00:00:00+05:30'))).toBe(true);
    expect(whatsAppTemplateOver('order.confirmed', new Date('2030-01-01T00:00:00Z'))).toBe(false);
    expect(metaActionFor('template_over')).toEqual({ kind: 'stop', reason: 'template_over' });
  });

  it('is a link the Links report knows by name, among our own messages', () => {
    expect(KNOWN_LINKS.filter((l) => l.campaign === 'mechanic-invite' && l.content === '')).toEqual([
      {
        source: 'whatsapp',
        medium: 'message',
        campaign: 'mechanic-invite',
        content: '',
        group: 'own',
        name: { en: 'WhatsApp message: invite to mechanics', hi: 'व्हाट्सऐप संदेश: मैकेनिकों को न्योता' },
      },
    ]);
  });
});

describe('the short invites (founder 2026-12-26: "the message kinda cuts off", "we can do A and B both")', () => {
  const SHORT = [
    [
      'outreach.mechanic_invite_ask',
      'mechanic_invite_ask',
      'ask',
      `🤔 गाड़ी की खराबी पकड़ में नहीं आ रही?
🎤 माइक दबाइए, दूसरे उस्तादों से पूछिए
🏅 अपना हुनर दिखाइए, नाम बनाइए
🎁 ₹100 छूट: पहला ऑर्डर ₹2,000+, 5 जनवरी तक
👇 जुड़ना मुफ़्त है, अभी जुड़िए`,
    ],
    [
      'outreach.mechanic_invite_name',
      'mechanic_invite_name',
      'name',
      `🏅 उस्ताद, आपके हुनर को मिले आपका नाम!
🎤 काम में अटकें तो उस्तादों से पूछिए
🎁 ₹100 छूट: पहला ऑर्डर ₹2,000+, 5 जनवरी तक
👇 जुड़ना मुफ़्त है, अभी जुड़िए`,
    ],
    // "This one seems to be the best one, most clearly telling about it" (founder, 2026-12-26).
    [
      'outreach.mechanic_invite_inside',
      'mechanic_invite_inside',
      'inside',
      `👀 उस्ताद अड्डा: मैकेनिकों का अपना नेटवर्क
🎤 बोलकर सवाल पूछिए, 📸 अपना काम दिखाइए
🏅 MechDost से सत्यापित उस्ताद बनिए
🎁 ₹100 छूट: पहला ऑर्डर ₹2,000+, 5 जनवरी तक
👇 जुड़ना मुफ़्त है, अभी जुड़िए`,
    ],
  ] as const;

  it.each(SHORT)(
    '%s: his words, its own picture and link, the footer and button of the first',
    (key, name, content, body) => {
      const [first] = buildMetaTemplates().filter((t) => t.key === KEY);
      const built = buildMetaTemplates().filter((t) => t.key === key);
      const url = `${LINK}&utm_content=${content}`;
      expect(built.map((t) => t.payload)).toEqual([
        {
          ...first?.payload,
          name,
          components: first?.payload.components.map((c) => {
            if (c.type === 'BODY') return { type: 'BODY', text: body };
            return c.type === 'BUTTONS'
              ? { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'अभी जुड़ें', url }] }
              : c;
          }),
        },
      ]);
      expect(built.flatMap((t) => metaTemplateProblems(t.payload))).toEqual([]);
      const image = campaignMessage(key, 'hi', {})?.image;
      expect(image).toBe(`https://mechdost.com/wa/outreach/mechanic-${content}-hi.png`);
      const png = readFileSync(`../../apps/web/public/wa/outreach/mechanic-${content}-hi.png`);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 628]);
      expect(whatsAppTemplateOver(key, new Date('2027-01-06T00:00:00+05:30'))).toBe(true);
      expect(
        KNOWN_LINKS.filter((l) => l.campaign === 'mechanic-invite' && l.content === content),
      ).toHaveLength(1);
    },
  );

  it.each(SHORT)(
    '%s has nothing a cut could break: five short lines at most, none empty, no bold',
    (_key, _name, _content, body) => {
      const lines = body.split('\n');
      expect(lines.length).toBeLessThanOrEqual(5);
      expect(lines.every((l) => l.trim() !== '' && l.length <= 48)).toBe(true);
      expect(body).not.toMatch(/[*_~]/u);
    },
  );
});
