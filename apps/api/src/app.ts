import { OpenAPIHono } from '@hono/zod-openapi';
import { createMiddleware } from 'hono/factory';
import { routePath } from 'hono/route';
import { timeout } from 'hono/timeout';
import { SessionCache } from './auth/session-cache';
import { handleError, handleNotFound } from './errors';
import { log } from './logger';
import { readApiLimits } from '@mechdost/db/repo';
import { apiRateLimit } from './middleware/api-rate-limit';
import { ApiLimitsProvider } from './rate-limit/api-limits';
import { securityMiddleware } from './middleware/security';
import { adminAnalyticsRoutes } from './routes/admin-analytics';
import { adminCatalogueRoutes } from './routes/admin-catalogue';
import { adminPriceRoutes } from './routes/admin-prices';
import { adminCustomerRoutes } from './routes/admin-customers';
import { adminStaffRoutes } from './routes/admin-staff';
import { adminAuditRoutes } from './routes/admin-audit';
import { adminExportRoutes } from './routes/admin-exports';
import { adminCampaignRoutes } from './routes/admin-campaigns';
import { adminNotificationRoutes } from './routes/admin-notifications';
import { staffWaAlertsRoutes } from './routes/staff-wa-alerts';
import { adminOrderRoutes } from './routes/admin-orders';
import { adminMechanicRoutes } from './routes/admin-mechanics';
import { adminScopeRoutes } from './routes/admin-scope';
import { adminSearchRoutes } from './routes/admin-search';
import { adminSettingsRoutes } from './routes/admin-settings';
import { adminErrorRoutes } from './routes/admin-errors';
import { adminUsageRoutes } from './routes/admin-usage';
import { adminOpsRoutes } from './routes/admin-ops';
import { adminAssistantRoutes } from './routes/admin-assistant';
import { createAssistantRuntime } from './assistant/runtime';
import { adminGarageRoutes } from './routes/admin-garage';
import { vehicleAdminRoutes, vehiclePublicRoutes } from './routes/vehicles';
import { assistantRoutes } from './routes/assistant';
import { garageAiRoutes } from './routes/garage-ai';
import { garageAiToolsRoutes } from './routes/garage-ai-tools';
import { authRoutes } from './routes/auth';
import { authEmailRoutes } from './routes/auth-emails';
import { codeAttemptRoutes } from './routes/code-attempts';
import { catalogueRoutes } from './routes/catalogue';
import { searchRoutes } from './routes/search';
import { adminRefundRoutes } from './routes/admin-refunds';
import { paymentRoutes, razorpayWebhookRoutes } from './routes/payments';
import { checkoutRoutes } from './routes/checkout';
import { codRoutes } from './routes/cod';
import { couponRoutes } from './routes/coupons';
import { coinRoutes } from './routes/coins';
import { savingsRoutes } from './routes/savings';
import { myRefundRoutes } from './routes/my-refunds';
import { payoutRoutes } from './routes/payouts';
import { adminContentRoutes, contentRoutes } from './routes/content';
import { siteConfigAdminRoutes, siteConfigPublicRoutes } from './routes/site-config';
import { eventRoutes } from './routes/events';
import { pincodeAdminRoutes, pincodePublicRoutes } from './routes/geo';
import { localityPublicRoutes } from './routes/geo-localities';
import { pincodeAreaAdminRoutes } from './routes/geo-areas';
import { accountRoutes } from './routes/account';
import { garageRoutes } from './routes/garage';
import { vehiclePhotoRoutes } from './routes/vehicle-photos';
import { storefrontRoutes } from './routes/storefront';
import { productPhotoRoutes } from './routes/product-photos';
import { noticeRoutes } from './routes/notices';
import {
  businessAccountRoutes,
  businessAdminRoutes,
  businessPublicRoutes,
} from './routes/business-applications';
import { meRoutes } from './routes/me';
import { sessionRoutes } from './routes/sessions';
import {
  partnerAdminRoutes,
  partnerMechanicRoutes,
  partnerWorkshopRoutes,
  partnerPublicRoutes,
  shopOnboardingRoutes,
} from './routes/partner-onboarding';
import { shopInventoryRoutes } from './routes/shop-inventory';
import { shopTeamRoutes } from './routes/shop-team';
import { shopStaffPerformanceRoutes } from './routes/shop-staff-performance';
import { partnerStatusRoutes, shopToolsRoutes } from './routes/shop-tools';
import { adminShopRoutes } from './routes/admin-shops';
import { shopOrderRoutes } from './routes/shop-orders';
import { supportRoutes } from './routes/support';
import { supportGuestRoutes } from './routes/support-guest';
import { systemRoutes } from './routes/system';
import { waLinkRoutes } from './routes/wa-links';
import { whatsAppWebhookRoutes } from './routes/whatsapp-webhook';
import { adminServiceRequestRoutes } from './routes/admin-service-requests';
import { serviceRequestRoutes } from './routes/service-requests';
import { adminQuoteRoutes, quotePhotoRoutes, quoteRoutes } from './routes/quotes';
import { workshopPortalRoutes } from './routes/workshop-portal';
import { roadsideRoutes } from './routes/roadside';
import { adminRoadsideRoutes } from './routes/admin-roadside';
import { adminServiceTypeRoutes } from './routes/admin-service-types';
import { mechanicRoadsideRoutes } from './routes/mechanic-roadside';
import { workshopRoadsideRoutes } from './routes/workshop-roadside';
import {
  deliveryAdminRoutes,
  deliveryAgentRoutes,
  deliveryCustomerRoutes,
  deliveryPublicRoutes,
  deliveryShopRoutes,
} from './routes/delivery';
import { workshopAnalyticsRoutes } from './routes/workshop-analytics';
import { servicePhotoRoutes } from './routes/service-photos';
import { workshopAdminRoutes, workshopPublicRoutes } from './routes/workshops';
import { reviewPublicRoutes, reviewRoutes } from './routes/reviews';
import { recommendationRoutes } from './routes/recommendations';
import { productBoostRoutes } from './routes/product-boosts';
import { recentlyViewedRoutes } from './routes/recently-viewed';
import { deviceRoutes } from './routes/devices';
import { meAccessRoutes } from './routes/me-access';
import { passwordRoutes } from './routes/password';
import { resumeRoutes } from './routes/auth-resume';
import { privacyRoutes } from './routes/privacy';
import { pincodeWaitlistRoutes } from './routes/pincode-waitlist';
import { priceAlertRoutes } from './routes/price-alerts';
import { adminUstaadConsoleRoutes } from './routes/admin-ustaad-console';
import { adminUstaadMonthRoutes } from './routes/admin-ustaad-month';
import { adminUstaadModerationRoutes } from './routes/admin-ustaad-moderation';
import { adminUstaadStaffRoutes } from './routes/admin-ustaad-staff';
import { adminUstaadSettingsRoutes } from './routes/admin-ustaad-settings';
import { adminUstaadVerificationRoutes } from './routes/admin-ustaad-verification';
import { adminUstaadThreadRoutes } from './routes/admin-ustaad-threads';
import { workshopUstaadRoutes } from './routes/workshop-ustaad';
import { ustaadRoutes } from './routes/ustaad/index';
import { ustaadAccessCache } from './middleware/ustaad-member';
import type { AppDeps, AppEnv } from './types';
import { validationHook } from './validation';
import { apiMetrics } from './ops/api-metrics';
import { requestWindow } from './ops/outage-watchdog';
import { batchWebRevalidation, publicCacheInvalidate, publicCacheRead } from './middleware/public-cache';
import { revalidateWeb } from './revalidate';

const REQUEST_TIMEOUT_MS = 10_000;

/** One line per request: route pattern (not the raw URL with ids/query), status, duration. No PII. */
function requestLogFor(deps: AppDeps) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const started = performance.now();
    await next();
    // System health (2026-12-02): counted in memory, flushed once a minute by a timer (ops/api-metrics.ts).
    apiMetrics.record(c.res.status, performance.now() - started);
    requestWindow.record(c.res.status);
    // A request that timed out may mean a dead pool: look at the database now (rate-limited, ops/db-health.ts).
    if (c.res.status === 504) deps.dbHealth?.suspect();
    log(c.res.status >= 500 ? 'error' : 'info', 'request', {
      requestId: c.get('requestId'),
      method: c.req.method,
      route: routePath(c),
      status: c.res.status,
      ms: Math.round(performance.now() - started),
    });
  });
}

/**
 * Build the API. Stateless (rule 7): per-instance caches are optional accelerators; shared state lives in
 * Postgres and Redis. Layout: system probes at the root, versioned business routes under /v1.
 */
export function createApp(deps: AppDeps) {
  const sessions = new SessionCache();
  // Customer assistant: in-process FAQ cache, caps and buffered logs (founder 2026-12-01; spec 18).
  const assistantRuntime =
    deps.assistantRuntime ?? createAssistantRuntime(deps.db, deps.aiMeter ? { meter: deps.aiMeter } : {});
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });

  app.use('*', ...securityMiddleware(deps.config));
  app.use('*', requestLogFor(deps));
  app.onError(handleError);
  app.notFound(handleNotFound);

  // Egress pass 3 (decision 2026-12-08): every write clears the public cache tags it can change (webhooks included).
  if (deps.publicCache)
    app.use(
      '*',
      publicCacheInvalidate(
        deps.publicCache,
        batchWebRevalidation((tags) => revalidateWeb(deps, tags)),
      ),
    );

  app.route('/', systemRoutes(deps));
  // Provider webhooks: signature-checked, outside /v1 (no user auth, no per-IP API limit; Meta retries).
  app.route('/', whatsAppWebhookRoutes(deps));
  app.route('/', razorpayWebhookRoutes(deps));

  const v1 = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  v1.use('*', timeout(REQUEST_TIMEOUT_MS));
  v1.use(
    '*',
    apiRateLimit(deps, new ApiLimitsProvider(() => readApiLimits(deps.db)), deps.config.ssrApiSecret),
  );
  // Public anonymous GETs from the shared cache (after the global per-IP limit, before the handlers).
  if (deps.publicCache) v1.use('*', publicCacheRead(deps.publicCache));
  v1.route('/', authRoutes(deps));
  v1.route('/', authEmailRoutes(deps, sessions));
  v1.route('/', codeAttemptRoutes(deps, sessions));
  v1.route('/', resumeRoutes(deps));
  v1.route('/', waLinkRoutes(deps));
  v1.route('/', passwordRoutes(deps, sessions));
  v1.route('/', meRoutes(deps, sessions));
  v1.route('/', sessionRoutes(deps, sessions));
  v1.route('/', businessAccountRoutes(deps, sessions));
  v1.route('/', businessPublicRoutes(deps));
  v1.route('/', businessAdminRoutes(deps, sessions));
  v1.route('/', accountRoutes(deps, sessions));
  v1.route('/', garageRoutes(deps, sessions));
  v1.route('/', storefrontRoutes(deps, sessions));
  v1.route('/', noticeRoutes(deps, sessions));
  v1.route('/', assistantRoutes(deps, sessions, assistantRuntime));
  v1.route('/', garageAiRoutes(deps, sessions));
  v1.route('/', garageAiToolsRoutes(deps, sessions));
  v1.route('/', catalogueRoutes(deps));
  v1.route('/', searchRoutes(deps));
  v1.route('/', contentRoutes(deps));
  v1.route('/', siteConfigPublicRoutes(deps));
  v1.route('/', siteConfigAdminRoutes(deps, sessions));
  v1.route('/', eventRoutes(deps));
  v1.route('/', checkoutRoutes(deps, sessions));
  v1.route('/', codRoutes(deps, sessions));
  v1.route('/', couponRoutes(deps, sessions));
  v1.route('/', paymentRoutes(deps, sessions));
  v1.route('/', adminRefundRoutes(deps, sessions));
  v1.route('/', coinRoutes(deps, sessions));
  v1.route('/', savingsRoutes(deps, sessions));
  v1.route('/', myRefundRoutes(deps, sessions));
  v1.route('/', payoutRoutes(deps, sessions));
  v1.route('/', adminNotificationRoutes(deps, sessions));
  v1.route('/', adminCampaignRoutes(deps, sessions));
  v1.route('/', staffWaAlertsRoutes(deps, sessions));
  v1.route('/', supportGuestRoutes(deps));
  v1.route('/', supportRoutes(deps, sessions));
  v1.route('/', adminCustomerRoutes(deps, sessions));
  v1.route('/', adminStaffRoutes(deps, sessions));
  v1.route('/', adminAuditRoutes(deps, sessions));
  v1.route('/', adminExportRoutes(deps, sessions));
  v1.route('/', adminCatalogueRoutes(deps, sessions));
  v1.route('/', adminPriceRoutes(deps, sessions));
  v1.route('/', adminOrderRoutes(deps, sessions));
  v1.route('/', adminSettingsRoutes(deps, sessions));
  v1.route('/', adminScopeRoutes(deps, sessions));
  v1.route('/', adminSearchRoutes(deps, sessions));
  v1.route('/', adminMechanicRoutes(deps, sessions));
  v1.route('/', adminAnalyticsRoutes(deps, sessions));
  v1.route('/', adminErrorRoutes(deps, sessions));
  v1.route('/', adminUsageRoutes(deps, sessions));
  v1.route('/', adminOpsRoutes(deps, sessions));
  v1.route('/', adminAssistantRoutes(deps, sessions, assistantRuntime));
  v1.route('/', adminGarageRoutes(deps, sessions));
  // After garageRoutes and adminGarageRoutes: their `/me/garage/*` and `/admin/garage/*` limits run first.
  v1.route('/', vehiclePhotoRoutes(deps, sessions));
  // Vehicle catalogue + picker lists (founder 2026-12-01).
  v1.route('/', vehiclePublicRoutes(deps));
  v1.route('/', vehicleAdminRoutes(deps, sessions));
  v1.route('/', adminContentRoutes(deps, sessions));
  v1.route('/', shopOrderRoutes(deps, sessions));
  v1.route('/', shopInventoryRoutes(deps, sessions));
  v1.route('/', shopTeamRoutes(deps, sessions));
  v1.route('/', shopToolsRoutes(deps, sessions));
  v1.route('/', shopStaffPerformanceRoutes(deps, sessions));
  v1.route('/', adminShopRoutes(deps, sessions));
  v1.route('/', partnerPublicRoutes(deps));
  v1.route('/', partnerStatusRoutes(deps));
  v1.route('/', partnerAdminRoutes(deps, sessions));
  v1.route('/', partnerMechanicRoutes(deps, sessions));
  v1.route('/', partnerWorkshopRoutes(deps, sessions));
  v1.route('/', shopOnboardingRoutes(deps, sessions));
  v1.route('/', workshopPublicRoutes(deps));
  v1.route('/', workshopAdminRoutes(deps, sessions));
  v1.route('/', serviceRequestRoutes(deps, sessions));
  v1.route('/', workshopPortalRoutes(deps, sessions));
  v1.route('/', roadsideRoutes(deps, sessions));
  v1.route('/', workshopRoadsideRoutes(deps, sessions));
  v1.route('/', mechanicRoadsideRoutes(deps, sessions));
  v1.route('/', adminRoadsideRoutes(deps, sessions));
  v1.route('/', adminServiceTypeRoutes(deps, sessions));
  // Delivery agents (spec 24).
  v1.route('/', deliveryPublicRoutes(deps));
  v1.route('/', deliveryAgentRoutes(deps, sessions));
  v1.route('/', deliveryShopRoutes(deps, sessions));
  v1.route('/', deliveryCustomerRoutes(deps, sessions));
  v1.route('/', deliveryAdminRoutes(deps, sessions));
  v1.route('/', workshopAnalyticsRoutes(deps, sessions));
  v1.route('/', servicePhotoRoutes(deps, sessions));
  v1.route('/', productPhotoRoutes(deps, sessions));
  v1.route('/', adminServiceRequestRoutes(deps, sessions));
  v1.route('/', quoteRoutes(deps, sessions));
  v1.route('/', adminQuoteRoutes(deps, sessions));
  v1.route('/', quotePhotoRoutes(deps));
  v1.route('/', reviewPublicRoutes(deps));
  v1.route('/', recommendationRoutes(deps, sessions));
  v1.route('/', productBoostRoutes(deps, sessions));
  v1.route('/', recentlyViewedRoutes(deps, sessions));
  v1.route('/', deviceRoutes(deps, sessions));
  // Admin → My account → Your access (founder 2026-12-08): the caller's own staff roles and staff sign-ins.
  v1.route('/', meAccessRoutes(deps, sessions));
  v1.route('/', privacyRoutes(deps, sessions));
  v1.route('/', pincodeWaitlistRoutes(deps, sessions));
  v1.route('/', priceAlertRoutes(deps, sessions));
  v1.route('/', reviewRoutes(deps, sessions));
  v1.route('/', pincodePublicRoutes(deps));
  v1.route('/', localityPublicRoutes(deps));
  v1.route('/', pincodeAdminRoutes(deps, sessions));
  v1.route('/', pincodeAreaAdminRoutes(deps, sessions));
  // Ustaad Network (spec 23): the access gate is inside `ustaadRoutes`; the admin save clears the same cache.
  const ustaadAccess = ustaadAccessCache(deps);
  v1.route('/', ustaadRoutes(deps, sessions, ustaadAccess));
  v1.route('/', adminUstaadSettingsRoutes(deps, sessions, ustaadAccess));
  v1.route('/', adminUstaadModerationRoutes(deps, sessions));
  v1.route('/', adminUstaadConsoleRoutes(deps, sessions));
  // Ustaad of the Month (founder 2026-12-08).
  v1.route('/', adminUstaadMonthRoutes(deps, sessions));
  // In-network staff tools, pinned/featured posts and network analytics (founder 2026-12-02).
  v1.route('/', adminUstaadStaffRoutes(deps, sessions));
  v1.route('/', adminUstaadVerificationRoutes(deps, sessions));
  v1.route('/', adminUstaadThreadRoutes(deps, sessions));
  v1.route('/', workshopUstaadRoutes(deps, sessions));
  app.route('/v1', v1);

  app.openAPIRegistry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'Firebase ID token',
  });
  if (deps.config.apiDocs) {
    app.doc31('/openapi.json', {
      openapi: '3.1.0',
      info: { title: 'MechDost API', version: '1.0.0', description: 'docs/specs — one spec per feature' },
    });
  }
  return app;
}
