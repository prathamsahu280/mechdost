import {
  AlertCancelledDto,
  AlertDto,
  AlertListDto,
  AlertsStoppedDto,
  AlertStateDto,
  CartRemindersDto,
  ReviewRequestsDto,
} from '@mechdost/shared/engagement';
import { authed } from './orders-api';

/**
 * Price-drop and back-in-stock alerts, and the person's switches for cart reminders and review requests (spec 10). Signed in only;
 * the person is the session's, never a field. Kept small: the ask page and the Account → Alerts list load it, the product page does not.
 */
const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

export const fetchAlertState = (locale: string, sku: string, city: string) =>
  authed(locale, `/me/alerts/state?${q({ sku, city, locale })}`, AlertStateDto);

export const createAlertRequest = (
  locale: string,
  body: {
    sku: string;
    city: string;
    kind: 'price_drop' | 'back_in_stock';
    source: 'product_page' | 'account';
  },
) => authed(locale, `/me/alerts?${q({ locale })}`, AlertDto, { method: 'POST', body });

export const fetchAlerts = (locale: string) => authed(locale, `/me/alerts?${q({ locale })}`, AlertListDto);

export const cancelAlertRequest = (locale: string, id: string) =>
  authed(locale, `/me/alerts/${encodeURIComponent(id)}`, AlertCancelledDto, { method: 'DELETE' });

export const stopAllAlertsRequest = (locale: string) =>
  authed(locale, '/me/alerts/stop', AlertsStoppedDto, { method: 'POST' });

export const setCartRemindersRequest = (locale: string, enabled: boolean) =>
  authed(locale, '/me/alerts/cart-reminders', CartRemindersDto, { method: 'PUT', body: { enabled } });

export const setReviewRequestsRequest = (locale: string, enabled: boolean) =>
  authed(locale, '/me/alerts/review-requests', ReviewRequestsDto, { method: 'PUT', body: { enabled } });
