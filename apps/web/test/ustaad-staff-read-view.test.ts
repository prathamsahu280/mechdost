import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { USTAAD_CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/ustaad/analytics';
import { gateContent, memberGateView } from '../src/lib/ustaad/standing-view';
import {
  setUstaadStaffCity,
  setUstaadStaffReader,
  staffCityQuery,
} from '../src/lib/ustaad/staff-reader-state';
import { staffReaderRefusal } from '../src/lib/ustaad/staff-reader';

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');
const DEVANAGARI = /[ऀ-ॿ]/;

/**
 * Founder 2026-12-03 (Q-U-STAFF1 = yes): "build the read only staff view along with the moderations that I told you to
 * show for the users". Staff who may read the network see the real pages read-only; staff who may not keep the card.
 */
describe('the read-only staff view (gate)', () => {
  const ok = (staffReadOnly: boolean | undefined) => ({
    state: 'ok' as const,
    data: { member: null, staffPreview: true, staffReadOnly },
  });

  it('a staff reader gets the real page under the read-only note; other staff keep the staff card', () => {
    expect(memberGateView(ok(true))).toBe('staff_read');
    expect(memberGateView(ok(false))).toBe('staff');
    expect(memberGateView(ok(undefined))).toBe('staff');
  });

  it('pages are closed to a staff reader unless they opt in (default deny); sections always show', () => {
    expect(gateContent('staff_read', 'page', true)).toBe('staff_read');
    expect(gateContent('staff_read', 'page')).toBe('staff_member_only');
    expect(gateContent('staff_read', 'section')).toBe('children');
  });

  it('only the read pages opt in: feed, Ask, a question, Jobs, a job, Discover, a post, a tag, a profile', () => {
    const read = [
      'ask/page.tsx',
      'q/[code]/page.tsx',
      'jobs/page.tsx',
      'jobs/[code]/page.tsx',
      'discover/page.tsx',
      'p/[id]/page.tsx',
      'tags/[slug]/page.tsx',
      'u/[handle]/page.tsx',
    ];
    for (const page of read)
      expect(src(`app/[locale]/ustaad/${page}`), page).toContain('<MemberGate staffRead>');
    for (const page of [
      'create/page.tsx',
      'me/page.tsx',
      'messages/page.tsx',
      'saved/page.tsx',
      'network/page.tsx',
      'ask/new/page.tsx',
      'jobs/new/page.tsx',
    ])
      expect(src(`app/[locale]/ustaad/${page}`), page).not.toContain('staffRead');
  });
});

describe('the network clients refuse a staff reader before the request goes out', () => {
  afterEach(() => {
    setUstaadStaffReader(false);
  });

  it('allow-listed reads go out; writes and own lists are refused with the API code', () => {
    setUstaadStaffReader(true);
    expect(staffReaderRefusal('GET', '/ustaad/feed?tab=for_you')).toBeNull();
    expect(staffReaderRefusal('GET', '/ustaad/posts/abc/comments')).toBeNull();
    expect(staffReaderRefusal('POST', '/ustaad/posts/abc/like')).toEqual({
      status: 403,
      code: 'USTAAD_STAFF_READ_ONLY',
    });
    expect(staffReaderRefusal('GET', '/ustaad/threads')).not.toBeNull();
    expect(staffReaderRefusal('GET', '/ustaad/onboarding')).not.toBeNull();
    // Staff routes are not network member routes: never refused here.
    expect(staffReaderRefusal('POST', '/admin/ustaad/items/act')).toBeNull();
  });

  it('the picked city goes on the city lists for a staff reader only (Q-U-STAFF2)', () => {
    setUstaadStaffCity('BLP');
    expect(staffCityQuery('?')).toBe('');
    setUstaadStaffReader(true);
    expect(staffCityQuery('?')).toBe('?city=BLP');
    setUstaadStaffCity(null);
    expect(staffCityQuery('&')).toBe('');
  });

  it('members are never refused', () => {
    expect(staffReaderRefusal('POST', '/ustaad/posts/abc/like')).toBeNull();
  });
});

describe('member controls are not drawn for a staff reader', () => {
  it('tools, composer, menus, Ask, Jobs, profile, stories, nav and header', () => {
    expect(src('components/ustaad/feed/post-card.tsx')).toContain('data-staff-read-tools');
    expect(src('components/ustaad/feed/comments-sheet.tsx')).toMatch(/reader \? null : composerSlot/);
    expect(src('components/ustaad/feed/post-menu.tsx')).toMatch(/step === 'menu' && reader/);
    expect(src('components/ustaad/saved/save-control.tsx')).toMatch(/if \(reader\) return null;/);
    // Asking also goes while staff have questions switched off (2026-12-24): one flag for both, both ask links behind it.
    expect(src('components/ustaad/qa/ask-list.tsx')).toMatch(/const canAsk = useCanAsk\(\) && !reader;/);
    expect(src('components/ustaad/qa/ask-list.tsx')).toMatch(/\{canAsk \? \(/);
    expect(src('components/ustaad/qa/ask-list.tsx')).toMatch(/\|\| !canAsk \? null : \(/);
    expect(src('components/ustaad/jobs/jobs-view.tsx')).toContain('!isUstaadStaffReaderNow()');
    expect(src('components/ustaad/feed/profile-screen.tsx')).toMatch(/showsStaffTools\(staffCaps\) \? \(/);
    expect(src('components/ustaad/feed/story-row.tsx')).toContain('<MemberOnly>');
    expect(src('components/ustaad/shell/ustaad-nav.tsx')).toMatch(/MEMBER_ONLY_TABS[^\n]*'create', 'me'/);
    expect(src('app/[locale]/ustaad/layout.tsx')).toMatch(/<MemberOnly>\s*<IzzatChip/);
  });

  it('copy exists in English and Hindi, analytics ids are in the catalogue', () => {
    const shell = (l: typeof en) => l.ustaad.shell as Record<string, string>;
    const feed = (l: typeof en) => l.ustaad.feed as Record<string, string>;
    for (const key of [
      'staffReadTitle',
      'staffReadBody',
      'staffReadConsole',
      'staffMemberOnlyTitle',
      'staffMemberOnlyBody',
      'staffMemberOnlyAction',
    ]) {
      expect(shell(en)[key], key).toBeTruthy();
      expect(shell(hi)[key], key).toMatch(DEVANAGARI);
    }
    for (const s of ['held', 'removed', 'hidden_author', 'expired', 'other']) {
      expect(feed(en)[`staffStatus_${s}`]).toBeTruthy();
      expect(feed(hi)[`staffStatus_${s}`]).toMatch(DEVANAGARI);
    }
    expect(USTAAD_CLIENT_EVENT_SCHEMAS).toHaveProperty('ustaad_staff_read_console');
    expect(USTAAD_CLIENT_EVENT_SCHEMAS).toHaveProperty('ustaad_staff_read_home');
    expect(USTAAD_CLIENT_EVENT_SCHEMAS).toHaveProperty('ustaad_staff_read_started');
    expect(USTAAD_CLIENT_EVENT_SCHEMAS).toHaveProperty('ustaad_staff_read_city');
    expect(shell(en).staffCityLabel).toBe('City');
    expect(shell(hi).staffCityLabel).toMatch(DEVANAGARI);
  });
});
