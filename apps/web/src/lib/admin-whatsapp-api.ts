import {
  WHATSAPP_PEOPLE_FIRST,
  WHATSAPP_PEOPLE_PAGE,
  WhatsappPeopleDto,
  WhatsappReportDto,
  type WhatsappPeople,
  type WhatsappReport,
} from '@mechdost/shared/admin-whatsapp-api';
import type { WaPeopleFilter } from '@mechdost/shared/whatsapp-report';
import { adminApi, type AdminResult } from './admin-api';
import { keptReport } from './report-cache';

/** Admin → Analytics → WhatsApp (founder 2026-12-25), checked with the shared schemas; loaded only by the lazy tab. */
export function fetchWhatsappReport(
  locale: string,
  q: { from: string; to: string },
): Promise<AdminResult<WhatsappReport>> {
  const path = `/admin/analytics/whatsapp?${new URLSearchParams(q).toString()}`;
  return keptReport(path, () => adminApi(locale, path, WhatsappReportDto));
}

export function fetchWhatsappPeople(
  locale: string,
  q: { from: string; to: string; filter: WaPeopleFilter },
  cursor: string | null,
): Promise<AdminResult<WhatsappPeople>> {
  const limit = String(cursor ? WHATSAPP_PEOPLE_PAGE : WHATSAPP_PEOPLE_FIRST);
  const p = new URLSearchParams({ ...q, limit, ...(cursor ? { cursor } : {}) });
  return adminApi(locale, `/admin/analytics/whatsapp/people?${p.toString()}`, WhatsappPeopleDto);
}
