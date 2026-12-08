/**
 * Founder demo only (2026-12-08): picks the mechanic-mode variant and landing for this browser, then goes home.
 * `GET /api/demo/mechanic-mode?variant=a|b|c|off&landing=network|home[&locale=hi]`. Exists only in browser-demo builds
 * (no API, demo sign-in); every other build answers 404, and the pre-paint script ignores the cookies outside demo
 * builds (`<html data-mx-demo>`). Not a user-facing toggle: nothing links here.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { SHOW_DEMO_CONTROLS } from '@/lib/data-mode';
import { demoMechanicCookies } from '@/lib/mechanic-mode';

export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  if (!SHOW_DEMO_CONTROLS) return new NextResponse(null, { status: 404 });
  const q = req.nextUrl.searchParams;
  const cookies = demoMechanicCookies(q.get('variant'), q.get('landing'));
  if (!cookies)
    return NextResponse.json({ error: 'variant=a|b|c|off or landing=network|home' }, { status: 400 });
  const back = q.get('locale') === 'hi' ? '/hi' : '/';
  const res = NextResponse.redirect(new URL(back, req.nextUrl.origin), 303);
  for (const c of cookies) res.headers.append('Set-Cookie', c);
  return res;
}
