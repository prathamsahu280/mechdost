/**
 * JS budget (spec 16; the 2026-11-27 deploy was blocked by it): the home page imports only the reminder's loader, which
 * must not pull Firebase, the demo session, messages or the email check into the home bundle. Those live in the lazily
 * imported `welcome-reminder.tsx` chunk.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const imports = (src: string) =>
  [...src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'([^']+)'/gm)].map((m) => ({
    typeOnly: Boolean(m[1]),
    from: m[2] ?? '',
  }));

describe('home welcome reminder loader', () => {
  it('imports only React, the storage mark and types; the reminder itself is a lazy chunk', () => {
    const src = read('../src/components/home/welcome-reminder-lazy.tsx');
    const runtime = imports(src)
      .filter((i) => !i.typeOnly)
      .map((i) => i.from);
    expect(runtime.sort()).toEqual(['@/lib/auth/welcome-flag', 'react']);
    expect(src).toContain("lazy(() => import('./welcome-reminder'))");
    for (const heavy of ['next-intl', '@/demo', 'firebase', 'use-email-status'])
      expect(src.includes(`from '${heavy}`), heavy).toBe(false);
  });

  it('the storage mark imports nothing', () => {
    expect(imports(read('../src/lib/auth/welcome-flag.ts'))).toEqual([]);
  });

  it('the home page gets its texts from the server, not a client message bundle', () => {
    const page = read('../src/app/[locale]/page.tsx');
    expect(page).toContain('<WelcomeReminderLazy locale={locale} labels={welcome} />');
    expect(read('../src/components/home/welcome-reminder.tsx')).not.toContain('next-intl');
  });

  it('the reminder uses no server-only link (LocalLink reads next-intl, and home has no intl provider in the browser)', () => {
    // Audit run 46830336002: ButtonLink → LocalLink → useLocale() threw and the home page showed its error screen.
    const runtime = imports(read('../src/components/home/welcome-reminder.tsx')).map((i) => i.from);
    expect(runtime).not.toContain('@/components/ui/button-link');
    expect(runtime).not.toContain('@/components/ui/local-link');
  });
});
