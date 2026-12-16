import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { whatsAppEventsFor } from '@mechdost/shared/whatsapp';
import { WA_EVENT_LABEL } from '../src/components/notices/wa-event-labels';

/** The partner list under "WhatsApp updates" (spec 10) names every WhatsApp event a partner would lose, in both languages. */
describe('partner WhatsApp events listed in Account -> Notifications', () => {
  it('every partner event has a label in `bell`, in English and Hindi', () => {
    for (const event of whatsAppEventsFor('partner')) {
      const key = (WA_EVENT_LABEL as Record<string, string | undefined>)[event];
      expect(key, event).toBeDefined();
      const bellEn = en.bell as Record<string, string>;
      const bellHi = hi.bell as Record<string, string>;
      expect(bellEn[key ?? ''], `${event} en`).toBeTruthy();
      expect(bellHi[key ?? ''], `${event} hi`).toMatch(/[\u0900-\u097f]/u);
    }
  });
});
