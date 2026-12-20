import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  META_TEMPLATE_COPY,
  buildMetaTemplates,
  metaTemplateProblems,
  whatsAppBodyText,
} from '../src/whatsapp-meta';
import { WHATSAPP_TEMPLATES } from '../src/whatsapp';
import { mechanicWelcomeImage, welcomeImageUrl } from '../src/whatsapp-welcome-image';

/** The picture welcomes the founder approved and submitted to Meta on 2026-12-17 (UTILITY, en + hi). */
const U = (p: string, c: string) =>
  `https://mechdost.com${p}?utm_source=whatsapp&utm_medium=notification&utm_campaign=${c}`;

const EXPECTED = {
  'account.welcome_photo': {
    name: 'account_welcome_photo',
    en: {
      body: '*Hi {{1}}, welcome to MechDost*\n\nYour account is ready. On this chat you will get:\n\n📦 Every step of your orders\n🔧 Workshop times, estimates and bills\n💬 Answers when you message us\n\nOne thing is left: park your vehicle in your garage, so we can check which parts fit it.',
      footer: 'Reply "stop notifications" to turn these off',
      button: 'Add my vehicle',
      url: U('/garage', 'welcome'),
    },
    hi: {
      body: '*नमस्ते {{1}}, MechDost में आपका स्वागत है*\n\nआपका अकाउंट तैयार है। इस चैट पर आपको मिलेगा:\n\n📦 आपके ऑर्डर की हर जानकारी\n🔧 वर्कशॉप का समय, अनुमानित खर्च और बिल\n💬 आपके सवालों के जवाब\n\nबस एक काम बाकी है: अपने गैराज में अपनी गाड़ी जोड़ें, ताकि हम जाँच सकें कि कौन से पार्ट उसमें फ़िट होंगे।',
      footer: 'बंद करने के लिए "stop notifications" लिखें',
      button: 'मेरी गाड़ी जोड़ें',
      url: U('/hi/garage', 'welcome'),
    },
  },
  'account.ready_photo': {
    name: 'account_ready_photo',
    en: {
      body: '*Hi {{1}}, your MechDost account is ready*\n\nYour account was created with this number. You will get updates about your orders and workshop bookings on this chat.',
      footer: 'Reply "stop notifications" to turn these off',
      button: 'Open my account',
      url: U('/account', 'welcome'),
    },
    hi: {
      body: '*नमस्ते {{1}}, आपका MechDost खाता तैयार है*\n\nआपका खाता इसी नंबर से बना है। आपके ऑर्डर और वर्कशॉप बुकिंग की जानकारी इसी चैट पर मिलेगी।',
      footer: 'बंद करने के लिए "stop notifications" लिखें',
      button: 'मेरा खाता खोलें',
      url: U('/hi/account', 'welcome'),
    },
  },
  'account.mechanic_welcome': {
    name: 'mechanic_welcome',
    en: {
      body: "*Hi {{1}}, welcome to the MechDost mechanic network*\n\nYour mechanic account is ready. On this chat you will get:\n\n💬 Replies to your questions from other mechanics\n🪪 Updates on your verification\n📦 Every step of your parts orders\n\nOne thing is left: verify your profile, so other mechanics know it's really you.",
      footer: 'Reply "stop notifications" to turn these off',
      button: 'Verify my profile',
      url: U('/ustaad/me/verify', 'mechanic_welcome'),
    },
    hi: {
      body: '*नमस्ते {{1}}, MechDost उस्ताद अड्डे में आपका स्वागत है*\n\nआपका मैकेनिक अकाउंट तैयार है। इस चैट पर आपको मिलेगा:\n\n💬 आपके सवालों पर दूसरे मैकेनिकों के जवाब\n🪪 आपके सत्यापन की जानकारी\n📦 आपके पार्ट ऑर्डर की हर जानकारी\n\nबस एक काम बाकी है: अपनी प्रोफ़ाइल का सत्यापन करें, ताकि दूसरे मैकेनिक जान सकें कि यह सच में आप हैं।',
      footer: 'बंद करने के लिए "stop notifications" लिखें',
      button: 'प्रोफ़ाइल सत्यापित करें',
      url: U('/hi/ustaad/me/verify', 'mechanic_welcome'),
    },
  },
} as const;

describe('picture welcome templates match what was submitted to Meta', () => {
  for (const [key, e] of Object.entries(EXPECTED) as [
    keyof typeof EXPECTED,
    (typeof EXPECTED)[keyof typeof EXPECTED],
  ][])
    describe(key, () => {
      it('is a utility template with one name parameter and an image header', () => {
        const t = WHATSAPP_TEMPLATES[key];
        expect(t.name).toBe(e.name);
        expect(t.category).toBe('utility');
        expect(t.params).toEqual(['name']);
        expect('header' in t && t.header).toBe('image');
        expect('urlParam' in t).toBe(false);
      });
      for (const lang of ['en', 'hi'] as const)
        it(`${lang}: body, footer, button and URL are exactly the submitted text`, () => {
          expect(whatsAppBodyText(key, lang)).toBe(e[lang].body);
          const copy = META_TEMPLATE_COPY[key];
          expect(copy.footer?.[lang]).toBe(e[lang].footer);
          expect(copy.button?.label[lang]).toBe(e[lang].button);
          const payload = buildMetaTemplates().find(
            (b) => b.key === key && b.payload.language === lang,
          )!.payload;
          expect(payload.components.map((c) => c.type)).toEqual(['HEADER', 'BODY', 'FOOTER', 'BUTTONS']);
          const buttons = payload.components.find((c) => c.type === 'BUTTONS');
          expect(buttons && 'buttons' in buttons && buttons.buttons[0]).toMatchObject({
            type: 'URL',
            text: e[lang].button,
            url: e[lang].url,
          });
          expect(payload.components[0]).toMatchObject({ type: 'HEADER', format: 'IMAGE' });
          expect(metaTemplateProblems(payload)).toEqual([]);
        });
    });
});

describe('welcome images', () => {
  it('the customer welcome uses the key picture in its language', () => {
    expect(welcomeImageUrl('key', 'en')).toBe('https://mechdost.com/wa/welcome/key-en.png');
    expect(welcomeImageUrl('key', 'hi')).toBe('https://mechdost.com/wa/welcome/key-hi.png');
  });
  it('the mechanic welcome alternates garage and parts by account id, the same one every time', () => {
    const ids = Array.from(
      { length: 64 },
      (_, i) => `0190f3a2-7c1e-7b2a-9d3e-${String(i).padStart(12, '0')}`,
    );
    const picks = ids.map((id) => mechanicWelcomeImage(id));
    expect(new Set(picks)).toEqual(new Set(['garage', 'parts']));
    expect(ids.map((id) => mechanicWelcomeImage(id))).toEqual(picks);
  });
  it.each(['key', 'garage', 'parts'] as const)(
    '%s pictures exist in public/wa/welcome, PNG, under 1 MB',
    (variant) => {
      for (const lang of ['en', 'hi'] as const) {
        const file = fileURLToPath(
          new URL(`../../../apps/web/public/wa/welcome/${variant}-${lang}.png`, import.meta.url),
        );
        expect(existsSync(file), file).toBe(true);
        expect(statSync(file).size).toBeLessThan(1_000_000);
        expect([...readFileSync(file).subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
      }
    },
  );
});
