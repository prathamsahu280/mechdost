/**
 * The website's own "is this process up" answer, for Docker's health check (2026-12-15). It renders nothing and calls
 * nothing: the old check fetched `/` every 5 s, which kept the home page's 60 s cache expiring and refetched the product
 * list from the API (and so the database) all day and night with nobody on the site (egress, spec 16). The database is
 * proven by the API's `/ready` (`select 1`, cached 5 s), which its own health check and the outage watchdog read.
 */
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ status: 'ok' }, { headers: { 'cache-control': 'no-store' } });
}
