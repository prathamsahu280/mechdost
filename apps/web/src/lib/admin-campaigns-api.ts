import {
  CampaignDetailDto,
  CampaignListDto,
  CampaignResultsDto,
  type CampaignAction,
  type CampaignCreate,
  type CampaignDetail,
  type CampaignEdit,
  type CampaignList,
  type CampaignResults,
} from '@mechdost/shared/admin-campaigns-api';
import { adminApi, type AdminResult, type ResponseSchema } from './admin-api';

/** Admin → Notifications → Campaigns (founder 2026-12-25): owners only, checked with the shared schemas; loaded only by the lazy tab. */
const PATH = '/admin/campaigns';

/** The answer to a button is read again with the screen: only whether it worked matters here. */
const ANY: ResponseSchema<unknown> = { safeParse: (data) => ({ success: true, data }) };
const IdOf: ResponseSchema<{ id: string }> = {
  safeParse: (v) =>
    typeof v === 'object' && v !== null && 'id' in v && typeof v.id === 'string'
      ? { success: true, data: { id: v.id } }
      : { success: false },
};

export const fetchCampaigns = (locale: string): Promise<AdminResult<CampaignList>> =>
  adminApi(locale, PATH, CampaignListDto);
export const fetchCampaignResults = (locale: string): Promise<AdminResult<CampaignResults>> =>
  adminApi(locale, `${PATH}/results`, CampaignResultsDto);
export const fetchCampaign = (locale: string, id: string): Promise<AdminResult<CampaignDetail>> =>
  adminApi(locale, `${PATH}/${id}`, CampaignDetailDto);
export const createCampaign = (locale: string, body: CampaignCreate): Promise<AdminResult<{ id: string }>> =>
  adminApi(locale, PATH, IdOf, { method: 'POST', body });
export const editCampaign = (locale: string, id: string, body: CampaignEdit): Promise<AdminResult<unknown>> =>
  adminApi(locale, `${PATH}/${id}`, ANY, { method: 'PATCH', body });
export const pressCampaign = (
  locale: string,
  id: string,
  action: CampaignAction,
  version: number,
): Promise<AdminResult<unknown>> =>
  adminApi(locale, `${PATH}/${id}/${action}`, ANY, {
    method: 'POST',
    // Pause and End go through whatever this page still shows.
    body: action === 'pause' || action === 'stop' ? {} : { version },
  });
export const testCampaign = (
  locale: string,
  id: string,
  language: 'en' | 'hi',
): Promise<AdminResult<unknown>> =>
  adminApi(locale, `${PATH}/${id}/test`, ANY, { method: 'POST', body: { language } });
