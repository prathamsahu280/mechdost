/**
 * Quiet answers for the screens a navigation row walks to that no section row owns (batch 3c-3, 2026-11-16):
 * nothing waiting, no coins, no applications. Every body carries its shared schema (hard rule 4). A section row's
 * own mock is listed before these (`auditMocksFor`), so a row that cares about a screen keeps its own answer.
 */
import { NotificationTemplateList, WhatsAppUsage } from '@mechdost/shared/admin-config-api';
import { CoinLedgerDto, MyCoinsDto } from '@mechdost/shared/coins-api';
import { NoticePreferencesViewDto } from '@mechdost/shared/notice-api';
import { BusinessApplicationPage, TradeProfile } from '@mechdost/shared/business-api';
import { ApplicationPage } from '@mechdost/shared/partner-api';
import { MyShopInvites } from '@mechdost/shared/shop-team';
import { MyRefundPageDto } from '@mechdost/shared/refunds-api';
import type { Mock, Reply } from './mock-api.ts';

type Dto<S extends { parse(value: unknown): unknown }> = ReturnType<S['parse']>;

export function navQuietMocks(): Mock[] {
  return [
    // The account's Refunds section (spec 05): no refund yet.
    {
      method: 'GET',
      path: /^\/me\/refunds$/,
      schema: MyRefundPageDto,
      reply: (): Reply => ({ body: { refunds: [], nextCursor: null } satisfies Dto<typeof MyRefundPageDto> }),
    },
    {
      method: 'GET',
      path: /^\/admin\/partner-applications$/,
      schema: ApplicationPage,
      reply: (): Reply => ({ body: { items: [], nextCursor: null } satisfies Dto<typeof ApplicationPage> }),
    },
    // Audience entry (2026-11-22): the admin's trade/fleet queue and the customer's trade status (account overview).
    {
      method: 'GET',
      path: /^\/admin\/business-applications$/,
      schema: BusinessApplicationPage,
      reply: (): Reply => ({
        body: { items: [], nextCursor: null } satisfies Dto<typeof BusinessApplicationPage>,
      }),
    },
    {
      method: 'GET',
      path: /^\/me\/trade$/,
      schema: TradeProfile,
      reply: (): Reply => ({
        body: { status: 'none', businessName: null, gstin: null } satisfies Dto<typeof TradeProfile>,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/notifications\/templates$/,
      schema: NotificationTemplateList,
      reply: (): Reply => ({
        body: { templates: [], whatsappCatalogue: [], whatsappStatusSyncedAt: null } satisfies Dto<
          typeof NotificationTemplateList
        >,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/notifications\/whatsapp$/,
      schema: WhatsAppUsage,
      reply: (): Reply => ({
        body: {
          budgetPaise: null,
          budgetVersion: null,
          monthStart: '2026-11-01',
          sent: 0,
          delivered: 0,
          read: 0,
          failed: 0,
          costPaise: 0,
          overBudget: false,
          byCategory: [],
        } satisfies Dto<typeof WhatsAppUsage>,
      }),
    },
    {
      method: 'GET',
      path: /^\/me\/shop-invites$/,
      schema: MyShopInvites,
      reply: (): Reply => ({ body: { invites: [] } satisfies Dto<typeof MyShopInvites> }),
    },
    {
      method: 'GET',
      path: /^\/me\/coins$/,
      schema: MyCoinsDto,
      reply: (): Reply => ({
        body: {
          balance: 0,
          lifetimeEarned: 0,
          pendingCoins: 0,
          pending: [],
          nextExpiry: null,
          rules: {
            coinValuePaise: 100,
            maxRedeemBp: 2000,
            minOrderPaise: 50000,
            expiryDays: 365,
            unlockDays: 7,
            earnOrderBp: 100,
            firstOrderBonus: 50,
            workshopBookingBonus: 25,
            workshopRewardMinBillPaise: 100000,
            workshopRewardCooldownDays: 30,
          },
        } satisfies Dto<typeof MyCoinsDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/me\/notification-preferences$/,
      schema: NoticePreferencesViewDto,
      reply: (): Reply => ({
        body: {
          pushTransactional: true,
          promotions: false,
          whatsappUpdates: true,
          whatsappNumberMasked: '+91 ••••• ••210',
          promptSnoozeDays: 7,
          softAskEnabled: true,
          softAskMaxDismiss: 2,
          softAskGeneralMinPages: 3,
          softAskGeneralMinSeconds: 60,
        } satisfies Dto<typeof NoticePreferencesViewDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/me\/coins\/ledger$/,
      schema: CoinLedgerDto,
      reply: (): Reply => ({ body: { entries: [], nextCursor: null } satisfies Dto<typeof CoinLedgerDto> }),
    },
  ];
}
