import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { contentSecurityPolicy, INLINE_SCRIPT_HASHES } from '../src/lib/csp';
import { offerOverTag } from '../src/lib/offer-over';
import { SITE_LAYOUT_SCRIPT } from '../src/lib/site-layout';
import { THEME_INIT_SCRIPT } from '../src/lib/theme';

const directive = (policy: string, name: string) =>
  policy
    .split('; ')
    .find((d) => d.startsWith(`${name} `))
    ?.slice(name.length + 1)
    .split(' ') ?? [];

describe('content security policy (ruling 2026-11-09)', () => {
  it('demo build: own origin and the map hosts only; no plugins or eval; the only frame is the YouTube player', () => {
    const p = contentSecurityPolicy({ dev: false, authMode: 'demo' });
    expect(directive(p, 'script-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(directive(p, 'connect-src')).toEqual([
      "'self'",
      'https://tiles.openfreemap.org',
      'https://server.arcgisonline.com',
    ]);
    expect(directive(p, 'frame-src')).toEqual(['https://www.youtube-nocookie.com']);
    expect(directive(p, 'object-src')).toEqual(["'none'"]);
    expect(directive(p, 'frame-ancestors')).toEqual(["'none'"]);
    expect(p).not.toContain('unsafe-eval');
    expect(p).not.toContain('google');
  });

  it('real sign-in adds exactly Turnstile, reCAPTCHA, Firebase Auth and the API', () => {
    const p = contentSecurityPolicy({
      dev: false,
      authMode: 'firebase',
      apiUrl: 'https://api.mechdost.com/v1',
      firebaseAuthDomain: 'mechdost-prod.firebaseapp.com',
    });
    expect(directive(p, 'script-src')).toEqual(
      expect.arrayContaining(['https://challenges.cloudflare.com', 'https://www.google.com/recaptcha/']),
    );
    expect(directive(p, 'connect-src')).toEqual(
      expect.arrayContaining([
        'https://api.mechdost.com',
        'https://identitytoolkit.googleapis.com',
        'https://securetoken.googleapis.com',
        // Web push (spec 10): the browser registers its token with these two.
        'https://fcmregistrations.googleapis.com',
        'https://firebaseinstallations.googleapis.com',
        // Phone sign-in's invisible reCAPTCHA posts to /recaptcha/api2/clr (blocked in the real-API pass, 2026-11-16).
        'https://www.google.com/recaptcha/',
      ]),
    );
    // Demo builds never talk to Firebase push.
    expect(directive(contentSecurityPolicy({ dev: false, authMode: 'demo' }), 'connect-src')).not.toContain(
      'https://fcmregistrations.googleapis.com',
    );
    expect(directive(p, 'frame-src')).toEqual(
      expect.arrayContaining(['https://challenges.cloudflare.com', 'https://mechdost-prod.firebaseapp.com']),
    );
    expect(p).not.toContain('http://127.0.0.1');
  });

  it('live updates: the Firebase database host (https and wss) only in real mode and only for a Firebase host', () => {
    const url = 'https://mechdost-default-rtdb.asia-southeast1.firebasedatabase.app';
    const real = contentSecurityPolicy({ dev: false, authMode: 'firebase', databaseUrl: url });
    expect(directive(real, 'connect-src')).toEqual(
      expect.arrayContaining([url, 'wss://mechdost-default-rtdb.asia-southeast1.firebasedatabase.app']),
    );
    expect(
      directive(contentSecurityPolicy({ dev: false, authMode: 'demo', databaseUrl: url }), 'connect-src'),
    ).not.toContain(url);
    const evil = contentSecurityPolicy({
      dev: false,
      authMode: 'firebase',
      databaseUrl: 'https://evil.example.com',
    });
    expect(evil).not.toContain('evil.example.com');
  });

  it('Sentry: only the ingest host of the configured DSN (EU region), only when a DSN is set', () => {
    const dsn =
      'https://0123456789abcdef0123456789abcdef@o4500000000000000.ingest.de.sentry.io/4500000000000001';
    const p = contentSecurityPolicy({ dev: false, authMode: 'demo', sentryDsn: dsn });
    expect(directive(p, 'connect-src')).toContain('https://o4500000000000000.ingest.de.sentry.io');
    expect(p).not.toContain('0123456789abcdef0123456789abcdef');
    expect(contentSecurityPolicy({ dev: false, authMode: 'demo' })).not.toContain('sentry');
    for (const bad of [
      '',
      'not a dsn',
      'http://k@o1.ingest.de.sentry.io/1',
      'https://k@evil.example.com/1',
    ]) {
      expect(contentSecurityPolicy({ dev: false, authMode: 'demo', sentryDsn: bad })).not.toMatch(
        /sentry|evil/u,
      );
    }
  });

  it('development allows eval and the dev socket; a bad API URL is ignored, not allowed', () => {
    const p = contentSecurityPolicy({ dev: true, authMode: 'demo', apiUrl: 'not a url' });
    expect(directive(p, 'script-src')).toContain("'unsafe-eval'");
    expect(directive(p, 'connect-src')).toContain('ws:');
    expect(directive(p, 'connect-src')).not.toContain('not');
  });

  it('with a nonce (the /login page in real mode): nonce + strict-dynamic; inline only as an old-browser fallback', () => {
    const p = contentSecurityPolicy({ dev: false, authMode: 'firebase', nonce: 'bm9uY2UtMTIz' });
    const script = directive(p, 'script-src');
    expect(script.slice(0, 3)).toEqual(["'self'", "'nonce-bm9uY2UtMTIz'", "'strict-dynamic'"]);
    // CSP2+ browsers ignore 'unsafe-inline' once a nonce is present; it only keeps CSP1 browsers working.
    expect(script).toContain("'unsafe-inline'");
    // The layout's two fixed inline scripts carry no nonce: they are allowed by their exact hash.
    for (const source of [THEME_INIT_SCRIPT, SITE_LAYOUT_SCRIPT])
      expect(script).toContain(`'sha256-${createHash('sha256').update(source).digest('base64')}'`);
    expect(directive(p, 'object-src')).toEqual(["'none'"]);
  });

  it('video-link posts (spec 23 § 10b): the privacy-enhanced player frame and the YouTube image host only', () => {
    for (const authMode of ['demo', 'firebase'] as const) {
      const p = contentSecurityPolicy({ dev: false, authMode });
      expect(directive(p, 'frame-src')).toContain('https://www.youtube-nocookie.com');
      expect(directive(p, 'img-src')).toContain('https://i.ytimg.com');
      // No YouTube script, connection or full-cookie player anywhere.
      expect(directive(p, 'frame-src')).not.toContain('https://www.youtube.com');
      expect(directive(p, 'script-src').join(' ')).not.toContain('youtube');
      expect(directive(p, 'connect-src').join(' ')).not.toMatch(/youtube|ytimg/);
    }
  });
});

describe('the end of the first order offer on /login', () => {
  it('its script has one text whatever the end, and that text is on the list', () => {
    const text = (endsAt: string) => /^<script[^>]*>(.*)<\/script>$/.exec(offerOverTag(endsAt))?.[1] ?? '';
    const now = text('2027-01-05T23:59:59.999+05:30');
    expect(now).toContain('data-offer-over');
    expect(text('2027-03-01T00:00:00+05:30')).toBe(now);
    const hash = createHash('sha256').update(now).digest('base64');
    expect(INLINE_SCRIPT_HASHES).toContain(`'sha256-${hash}'`);
  });
});
