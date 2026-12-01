import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import type { EditableContent } from '@mechdost/shared/ustaad/dto/edit';

const authed = vi.fn();
vi.mock('../src/lib/orders-api', () => ({ authed: (...a: unknown[]): unknown => authed(...a) }));
vi.mock('../src/lib/analytics', () => ({ track: vi.fn() }));

import { changesOf } from '../src/components/ustaad/feed/edit-form';
import { apiSocialClient } from '../src/lib/ustaad/social-api';

/** Members edit their own words (founder 2026-12-01, Q-U-MINE1, spec 23 § 21z.9). */
const base: EditableContent = {
  kind: 'post',
  id: '0193a000-0000-7000-8000-000000000001',
  version: 3,
  title: null,
  body: 'Clean the earth point',
  fixSymptom: null,
  fixCause: null,
  fixFix: null,
  pollOptions: null,
  pollLocked: false,
  media: [],
  held: false,
  editedAt: null,
};
const draft = (over: Partial<Record<string, string | string[]>> = {}) => ({
  title: '',
  body: 'Clean the earth point',
  fixSymptom: '',
  fixCause: '',
  fixFix: '',
  options: [] as string[],
  ...over,
});

describe('what the edit form sends', () => {
  it('sends nothing when nothing changed', () => {
    expect(changesOf(base, draft())).toBeNull();
    expect(changesOf(base, draft({ body: '  Clean the earth point  ' }))).toBeNull();
  });
  it('sends only the changed field, with the version the member saw', () => {
    expect(changesOf(base, draft({ body: 'Clean the earth point and terminals' }))).toEqual({
      kind: 'post',
      version: 3,
      correction: 'none',
      body: 'Clean the earth point and terminals',
    });
  });
  it('a locked poll never sends its options; an open one sends them all', () => {
    const poll = { ...base, pollOptions: ['10W30', '20W40'] };
    const edited = draft({ options: ['10W-30', '20W40'] });
    expect(changesOf({ ...poll, pollLocked: true }, edited)).toBeNull();
    expect(changesOf(poll, edited)).toMatchObject({ pollOptions: ['10W-30', '20W40'] });
  });
  it('a question sends the title and body it changed; an answer sends its body', () => {
    const q: EditableContent = { ...base, kind: 'question', title: 'Pickup kam hai', body: null };
    expect(changesOf(q, draft({ title: 'Activa pickup kam hai', body: '' }))).toEqual({
      kind: 'question',
      version: 3,
      correction: 'none',
      title: 'Activa pickup kam hai',
    });
    const a: EditableContent = { ...base, kind: 'answer', body: 'Plug saaf karo' };
    expect(changesOf(a, draft({ body: 'Plug aur filter dekho' }))).toMatchObject({
      kind: 'answer',
      body: 'Plug aur filter dekho',
    });
  });
});

describe('real client: edit calls', () => {
  beforeEach(() => {
    authed.mockReset();
    authed.mockResolvedValue({ ok: true, data: null });
  });
  it('loads with GET and saves with PATCH on the member route', async () => {
    const c = apiSocialClient('en');
    await c.editable(base.id);
    await c.editContent(base.id, { kind: 'answer', version: 2, body: 'New words', correction: 'none' });
    expect(authed.mock.calls[0]?.[1]).toBe(`/ustaad/me/posts/${base.id}`);
    expect(authed.mock.calls[1]?.[1]).toBe(`/ustaad/me/posts/${base.id}`);
    expect(authed.mock.calls[1]?.[3]).toMatchObject({ method: 'PATCH' });
  });
});

describe('words and events', () => {
  const keys = [
    'edit',
    'editPost',
    'editedMark',
    'editTitle_post',
    'editTitle_question',
    'editTitle_answer',
    'editStale',
    'editBlocked',
    'editPollLocked',
    'editSave',
    'editSaved',
    'editSavedHeld',
  ];
  it('every edit word exists in English and Hindi', () => {
    for (const k of keys) {
      expect(en.ustaad.feed, k).toHaveProperty(k);
      expect(hi.ustaad.feed, k).toHaveProperty(k);
    }
    expect(hi.ustaad.mine.edit).not.toBe(en.ustaad.mine.edit);
  });
  it('the client events take codes only', () => {
    const opened = CLIENT_EVENT_SCHEMAS.ustaad_edit_opened;
    expect(opened.safeParse({ kind: 'post', from: 'post_menu' }).success).toBe(true);
    expect(opened.safeParse({ kind: 'post', from: 'post_menu', body: 'words' }).success).toBe(false);
    expect(
      CLIENT_EVENT_SCHEMAS.ustaad_edit_refused.safeParse({ kind: 'answer', reason: 'stale' }).success,
    ).toBe(true);
  });
});

describe('member-written text is marked for the Hindi check', () => {
  it('My posts rows mark every place the member words show, and no aria-label holds them', () => {
    const src = readFileSync(
      new URL('../src/components/ustaad/mine/my-posts-screen.tsx', import.meta.url),
      'utf8',
    );
    expect(src).not.toMatch(/aria-label=\{`\$\{kindLabel\}: \$\{words\}`\}/);
    const spans = src.match(/<span className="sr-only"[^>]*>\s*: \{words\}/g) ?? [];
    expect(spans).toHaveLength(3);
    for (const s of spans) expect(s).toContain('{...userText}');
    expect(src).toMatch(/<p\s+id=\{wordsId\}[^>]*\{\.\.\.userText\}/);
  });
});
