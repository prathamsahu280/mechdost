import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';

/** Hard rule 10: every string exists in English and Hindi (skill next-intl-hindi, website-testing §G3). */
interface Tree {
  [key: string]: string | Tree;
}

function leaves(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else for (const [k, v] of leaves(value, path)) out.set(k, v);
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort();

describe('locale messages', () => {
  const enLeaves = leaves(en);
  const hiLeaves = leaves(hi);

  it('have identical keys', () => {
    expect([...hiLeaves.keys()].sort()).toEqual([...enLeaves.keys()].sort());
  });

  it('have no empty values', () => {
    for (const [key, value] of [...enLeaves, ...hiLeaves]) expect(value.trim(), key).not.toBe('');
  });

  it('use the same ICU placeholders in both languages', () => {
    for (const [key, value] of enLeaves)
      expect(placeholders(hiLeaves.get(key) ?? ''), key).toEqual(placeholders(value));
  });

  it('are actually translated (Hindi text contains Devanagari unless it is a brand or number)', () => {
    const allowedLatin = new Set([
      'common.brand',
      'ustaad.labels.seg_ev', // EV: a technical token (hard rule 10)
      'ustaad.labels.work_ac', // AC: a technical token (hard rule 10)
      'ustaad.feed.share', // WhatsApp: a brand (hard rule 10)
      'ustaad.feed.officialBadge', // MechDost: the brand on official posts
      'ustaad.videoLink.source', // YouTube: the source label of a video-link post is a brand (hard rule 10)
      'ustaad.feed.kind_document', // PDF: a file-format code
      'ustaad.media.sizeKb', // KB: a unit (hard rule 10)
      'ustaad.media.sizeMb', // MB: a unit (hard rule 10)
      'ustaad.media.voiceElapsed', // "{elapsed} / {total}": two clock times, no words (voice player 2026-11-28)
      'announcement.brand',
      'raipur.langEn', // the English language name on the Raipur page's switch, written in English and marked lang="en"
      'language.other',
      'language.otherName',
      'chrome.searchEsc', // the Esc key's label, as printed on the keyboard
      'language.switch', // written in the other language on purpose, marked with lang= (chrome v4 account menu)
      'footer.whatsapp',
      'footer.copyright',
      'assistant.bot',
      'catalogue.mrp',
      'opsHealth.group_api', // API: a technical token (System health, 2026-12-02)
      'opsHealth.v_pct', // a number with % (unit)
      'opsHealth.v_ms', // a number with ms (unit)
      'opsHealth.v_count', // a bare number
      'portal.priceMrp', // "MRP {mrp}": the abbreviation is used as is in Hindi, like catalogue.mrp
      'compare.row.mrp', // the same abbreviation as a row label
      'compare.value.batteryType.agm', // AGM: a battery technology code
      'compare.unit.V', // units stay Latin (hard rule 10)
      'compare.unit.Ah',
      'policies.company.gstinLabel', // a registration code (hard rule 10 allows codes)
      'portal.appGstin', // the same registration-code label in the admin review
      'business.eyebrow_fleet', // the programme's brand name, "MechDost Uptime" (design 2026-11-22)
      'business.gstin', // a registration code, like checkout.gstin
      'business.admin_gstin',
      'checkout.gstin', // the buyer's GSTIN field label at checkout (a code)
      'request.lineGst', // "GST {rate}%" on an estimate line: the tax's name is used as is, like GSTIN
      'portal.field_gst', // the same tax name as a field label in the estimate builder
      'portal.cat_add_sku', // SKU: a stock-keeping code, as on the shop's own labels
      'portal.cat_add_mrp', // "MRP (₹)", like catalogue.mrp
      'portal.cat_add_unit_ml', // units stay Latin (hard rule 10)
      'portal.cat_add_unit_g',
      'portal.cat_add_unit_m',
      'adminUsage.limit_unit_gb', // units stay Latin (hard rule 10)
      'garage.ch_whatsapp', // the brand name WhatsApp
      'garageAiTools.draftEn', // message templates in the customer's chosen language: this one is English on purpose
      'garageAiTools.draftHinglish', // Hinglish template (Latin script is how it is written)
      'garageAiTools.chWhatsapp', // the brand name WhatsApp
      'garageAiTools.chSms', // SMS: a channel code
      'garageAiTools.langEn', // a language names itself, like language.other
      'garageAiTools.langHinglish',
      'garage.kmAt', // "{km} km": a unit only (My Garage history, 2026-11-29)
      // Assistant replies to a Hinglish message (founder 2026-12-01): Latin script is how Hinglish is written.
      'growth.source_whatsapp', // the brand name WhatsApp (growth traffic source, batch 7)
      'waNotices.alsoLose_hinglish',
      'waNotices.lose_shop_hinglish',
      'waNotices.lose_workshop_hinglish',
      'waNotices.lose_rider_hinglish',
      'waNotices.lose_mechanic_hinglish',
      'waNotices.lose_staff_hinglish',
      'waNotices.stopped_hinglish',
      'waNotices.started_hinglish',
      'waNotices.bare_hinglish',
      'waNotices.offersOn_hinglish',
      'waNotices.alreadyOff_hinglish',
      'assistant.srv_handoff_hinglish',
      'assistant.srv_capped_hinglish',
      'assistant.srv_max_turns_hinglish',
      'assistant.srv_open_page_hinglish',
      // WhatsApp auto-reply texts for Hinglish messages (2026-12-06) and a phone-number example.
      'assistant.srv_wa_handoff_hinglish',
      'assistant.srv_wa_no_agent_hinglish',
      'assistant.srv_wa_try_again_hinglish',
      'assistant.srv_found_product_hinglish',
      'assistant.srv_found_products_hinglish',
      'assistant.srv_found_contact_hinglish',
      'assistant.srv_roadside_call_hinglish',
      'assistant.srv_wa_media_hinglish',
      'assistant.srv_wa_media_voice_hinglish',
      'assistant.srv_wa_media_voice_photo_hinglish',
      'assistant.srv_wa_voice_long_hinglish',
      'assistant.srv_wa_voice_unheard_hinglish',
      'assistant.srv_wa_invite_join_hinglish',
      'assistant.srv_wa_invite_offer_hinglish',
      'assistant.srv_wa_invite_button_hinglish',
      'assistant.srv_wa_invite_pending_hinglish',
      'assistant.srv_wa_invite_no_hinglish',
      'assistant.srv_wa_signup_hinglish',
      'assistant.srv_wa_delivery_ask_plain_hinglish',
      'assistant.srv_wa_guard_empty_hinglish',
      'assistant.srv_safety_line_hinglish',
      'assistant.srv_wa_cannot_open_hinglish',
      'assistant.srv_wa_cannot_open_text_hinglish',
      'assistant.srv_fit_check_hinglish',
      'assistant.srv_identity_hinglish',
      'assistant.srv_web_unmatched_link_hinglish',
      'assistant.srv_web_signup_search_hinglish',
      'assistant.srv_wa_delivery_on_order_hinglish',
      'assistant.srv_wa_guard_ask_hinglish',
      'assistant.srv_wa_unmatched_q_part_hinglish',
      'assistant.srv_wa_unmatched_miss_hinglish',
      'assistant.srv_wa_unmatched_near_hinglish',
      'assistant.srv_wa_unmatched_guess_bearing_hinglish',
      'assistant.srv_wa_unmatched_guess_oil_grade_hinglish',
      'assistant.srv_wa_unmatched_guess_tyre_size_hinglish',
      'assistant.srv_wa_unmatched_guess_battery_hinglish',
      'assistant.srv_wa_unmatched_q_bearing_hinglish',
      'assistant.srv_wa_unmatched_q_oil_hinglish',
      'assistant.srv_wa_unmatched_q_tyre_hinglish',
      'assistant.srv_wa_unmatched_q_battery_hinglish',
      'assistant.srv_wa_unmatched_q_generic_hinglish',
      'assistant.srv_wa_unmatched_q_saved_hinglish',
      'assistant.srv_wa_unmatched_second_hinglish',
      'assistant.srv_wa_unmatched_agent_hinglish',
      'assistant.srv_wa_unmatched_link_hinglish',
      'assistant.srv_wa_signup_search_hinglish',
      'assistant.srv_wa_delivery_ask_hinglish',
      'assistant.srv_wa_delivery_pin_one_day_hinglish',
      'assistant.srv_wa_delivery_pin_local_hinglish',
      'assistant.srv_wa_delivery_pin_courier_hinglish',
      'assistant.srv_wa_delivery_pin_none_hinglish',
      'assistant.srv_wa_delivery_pin_unknown_hinglish',
      'assistant.srv_wa_signup_order_hinglish',
      'assistant.srv_wa_signup_delivery_hinglish',
      'assistant.srv_wa_signup_track_hinglish',
      'assistant.srv_wa_card_delivery_range_hinglish',
      'assistant.srv_wa_card_delivery_selected_hinglish',
      // WhatsApp product list and pick texts for Hinglish messages (2026-12-07).
      'assistant.srv_wa_list_button_hinglish',
      'assistant.srv_wa_list_section_hinglish',
      'assistant.srv_wa_list_body_both_hinglish',
      'assistant.srv_wa_list_body_category_hinglish',
      'assistant.srv_wa_list_body_brand_hinglish',
      'assistant.srv_wa_list_body_generic_hinglish',
      'assistant.srv_wa_view_product_hinglish',
      'assistant.srv_wa_pick_price_hinglish',
      'assistant.srv_wa_pick_made_for_hinglish',
      'assistant.srv_wa_card_view_hinglish',
      'assistant.srv_wa_card_intro_hinglish',
      'assistant.srv_wa_card_save_hinglish',
      'assistant.srv_wa_card_mrp_hinglish',
      'assistant.srv_wa_card_delivery_one_hinglish',
      'assistant.srv_wa_card_delivery_other_hinglish',
      'assistant.srv_wa_card_delivery_none_hinglish',
      'assistant.srv_wa_card_pay_hinglish',
      'assistant.srv_wa_card_no_price_hinglish',
      // "See all lubricants" button for Hinglish messages (2026-12-08).
      'assistant.srv_wa_see_category_hinglish',
      // WhatsApp photo lookup replies for Hinglish messages (founder 2026-12-14).
      'assistant.srv_wa_photo_exact_hinglish',
      'assistant.srv_wa_photo_similar_hinglish',
      'assistant.srv_wa_photo_none_hinglish',
      'assistant.srv_wa_photo_not_part_hinglish',
      'assistant.srv_wa_photo_unreadable_hinglish',
      'assistant.srv_wa_photo_capped_hinglish',
      'assistant.srv_wa_photo_privacy_hinglish',
      // WhatsApp follow-ups for Hinglish writers (founder 2026-12-27).
      'assistant.srv_wa_fu_button_join_hinglish',
      'assistant.srv_wa_fu_button_part_hinglish',
      'assistant.srv_wa_fu_part_hinglish',
      'assistant.srv_wa_fu_offer_hinglish',
      'assistant.srv_wa_fu_last_hinglish',
      'assistant.srv_wa_fu_stop_hinglish',
      'portal.api_set_phones_placeholder',
      'raipur.waText', // the founder's Hinglish WhatsApp draft: sent as typed text in the wa.me link, never shown on the page
    ]);
    for (const [key, value] of hiLeaves) {
      if (allowedLatin.has(key)) continue;
      if (!/\p{L}/u.test(value.replace(/\{[^}]*\}/g, ''))) continue; // placeholders and punctuation only
      expect(/[ऀ-ॿ]/.test(value), key).toBe(true);
    }
  });

  it('never contain mojibake from the concept capture', () => {
    for (const value of [...enLeaves.values(), ...hiLeaves.values()]) expect(value).not.toMatch(/Â|â€|Ã/);
  });
});
