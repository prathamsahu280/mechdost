import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';
import { adminHidden, missingTwin } from './lib/admin-hidden';
import { cspFromEnv, isLoginPath } from './lib/csp';
import { STAFF_HINT } from './lib/signed-in-hint';

const intl = createMiddleware(routing);

/**
 * Locale negotiation, and in real sign-in mode a per-request CSP nonce for `/login` (decisions 2026-11-09): the
 * nonce goes in the request header Next reads while rendering that page (next-intl forwards request headers) and
 * replaces the site-wide policy in the response. Never an auth boundary (Next middleware bypass class, security
 * research #4).
 *
 * Both rules, this one and `hideConsole`, go by the address about to be served (`servedPath`), never by the one typed.
 */
export default function proxy(request: NextRequest) {
  const plain = intl(request);
  if (process.env.NEXT_PUBLIC_AUTH_MODE !== 'firebase' || !isLoginPath(servedPath(request, plain)))
    return hideConsole(request, plain);
  const nonce = btoa(crypto.randomUUID());
  const policy = cspFromEnv(nonce);
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', policy);
  const response = intl(new NextRequest(request, { headers }));
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

/** The page Next is about to render: the language routing's rewrite, or the address itself when it is passed on. */
function servedPath(request: NextRequest, response: NextResponse): string {
  const to = response.headers.get('x-middleware-rewrite');
  return to ? new URL(to).pathname : request.nextUrl.pathname;
}

/**
 * `/admin` without the staff hint (founder 2026-12-22) is routed to an address no page has, so the answer is the
 * catch-all's own 404: the same status, headers, HTML and scripts as any unknown address. Decided from the address about
 * to be served, not from the one typed: how far the language routing cleans an address up changes with its version
 * (until next-intl 4.17.3 `/ad%09min` was served as `/admin`; since then only doubled slashes are). `missingTwin` still
 * reads every spelling, so an older or newer rule cannot open a gap. The pages check again (`guardAdminPage`).
 */
function hideConsole(request: NextRequest, response: NextResponse): NextResponse {
  if (!adminHidden(request.cookies.get(STAFF_HINT)?.value)) return response;
  if (response.headers.has('location')) return response; // the language redirect, as on every address
  const twin = missingTwin(servedPath(request, response));
  if (!twin) return response;
  const headers = new Headers(response.headers);
  headers.delete('x-middleware-next');
  return NextResponse.rewrite(new URL(`${twin}${request.nextUrl.search}`, request.url), { headers });
}

export const config = {
  // Everything except API routes, Next internals, Vercel internals and files with an extension; plus the Ustaad share
  // teaser, whose token has a dot (`{22}.{22}`) and would otherwise look like a file and skip the locale rewrite
  // (404, found by e2e 2026-11-26).
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)', '/ustaad/s/:token', '/hi/ustaad/s/:token'],
};
