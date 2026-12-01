/**
 * Typed fixtures of Me → My posts and Me → Liked / Kaam ka (founder 2026-11-30, spec 23 § 21z.8) for the API-mode
 * audit. Every body carries the shared schema the screen parses with (hard rule 4). Sample names only.
 *
 * Row states: My posts `list=mixed|posts-only|empty|error` (mixed = a live post, a held post, a removed post with its
 * reason, a question and an answer), `delete=idle|asking` (asking = the page set-up in `hooks.ts` presses the first
 * Delete); Liked / Kaam ka `type=like|useful`, `list=posts|empty|error`; every row `stress=long-text`.
 */
import { EditableContentDto } from '@mechdost/shared/ustaad/dto/edit';
import { FeedPageDto } from '@mechdost/shared/ustaad/dto/feed';
import { MyContentPageDto, type MyContentItem } from '@mechdost/shared/ustaad/dto/mine';
import {
  LikeStateResponse,
  StatusResponse,
  UsefulStateResponse,
} from '@mechdost/shared/ustaad/dto/responses';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';
import { failed, get, iso, LONG_EN, long, meMember, type Out, uuid } from './ustaad-member-fixtures.ts';
import { author, mediaMocks, medium, name, post } from './ustaad-social-fixtures.ts';

/** Media of the post the edit sheet opens on (`editMedia`): photos, one video, one voice note or one PDF. */
function editMedia(c: AuditCase) {
  const by: Record<string, () => ReturnType<typeof medium>[]> = {
    photos: () => [medium('image', 41), medium('image', 42), medium('image', 43)],
    video: () => [medium('video', 44)],
    voice: () => [medium('audio', 45, { durationMs: 42_000 })],
    pdf: () => [medium('document', 46)],
  };
  return by[c.state.editMedia ?? '']?.() ?? [];
}

const words = (c: AuditCase, en: string) => (long(c) ? `${en} ${LONG_EN}` : en);

function row(over: Partial<MyContentItem> & Pick<MyContentItem, 'id' | 'kind'>): MyContentItem {
  return {
    createdAt: iso(60),
    postKind: over.kind === 'post' ? 'text' : null,
    template: null,
    text: '',
    code: null,
    status: 'live',
    questionStatus: null,
    removedReason: null,
    counts: { likes: over.kind === 'post' ? 12 : null, useful: 2, replies: 3 },
    canDelete: over.kind === 'post',
    canEdit: true,
    edited: false,
    post: null,
    ...over,
  };
}

/** A post row carries the feed's post view (the screen renders the real card); a removed post keeps its summary. */
function withPost(c: AuditCase, r: MyContentItem): MyContentItem {
  if (r.kind !== 'post' || r.status === 'removed') return r;
  const media: Record<string, string> = {
    photo: 'image',
    voice: 'audio',
    video: 'video',
    document: 'document',
  };
  const kind = r.postKind ?? 'text';
  const mk = media[kind];
  return {
    ...r,
    post: post(c, author(c, 9, 'Me', 'मैं'), {
      id: r.id,
      kind,
      template: r.template,
      body: r.template === 'fix_log' ? null : r.text,
      fix:
        r.template === 'fix_log'
          ? { symptom: r.text, cause: words(c, 'Plug gap too wide'), fix: words(c, 'Set the gap to 0.8 mm') }
          : null,
      media: mk ? [medium(mk, 60 + r.id.length)] : [],
      mine: true,
      status: r.status === 'held' ? 'held' : 'visible',
      createdAt: r.createdAt,
    }),
  };
}

function myItems(c: AuditCase): MyContentItem[] {
  return rawItems(c).map((r) => withPost(c, r));
}

function rawItems(c: AuditCase): MyContentItem[] {
  if (c.state.list === 'empty') return [];
  // One row per kind of post, so every kind's row (badge, words, counts, Open) is checked.
  if (c.state.list === 'all-kinds')
    return (['text', 'photo', 'voice', 'video', 'document', 'poll'] as const).map((k, i) =>
      row({
        id: uuid(3200 + i),
        kind: 'post',
        postKind: k,
        text: words(c, `A ${k} post, with its own words`),
      }),
    );
  const posts = [
    row({ id: uuid(3001), kind: 'post', text: words(c, 'Battery terminal cleaned and tightened') }),
    row({
      id: uuid(3002),
      kind: 'post',
      postKind: 'photo',
      template: 'fix_log',
      text: words(c, 'Splendor starting problem fixed: plug gap'),
      status: 'held',
      createdAt: iso(120),
    }),
    row({
      id: uuid(3003),
      kind: 'post',
      text: words(c, 'Cheap engine oil, call me'),
      status: 'removed',
      removedReason: 'spam',
      canDelete: false,
      createdAt: iso(60 * 30),
    }),
  ];
  if (c.state.list === 'posts-only') return posts;
  return [
    ...posts,
    row({
      id: uuid(3004),
      kind: 'question',
      text: words(c, 'Activa 6G pickup is low, what to check?'),
      code: 'UQ-RPR-2026-AAAAA2',
      questionStatus: 'answered',
      counts: { likes: null, useful: 0, replies: 2 },
      createdAt: iso(60 * 40),
    }),
    row({
      id: uuid(3005),
      kind: 'answer',
      text: words(c, 'Set the plug gap to 0.8 mm and clean the carburettor jet'),
      code: 'UQ-RPR-2026-AAAAA2',
      counts: { likes: null, useful: 4, replies: 0 },
      createdAt: iso(60 * 50),
    }),
  ];
}

/** The edit sheet's load (`GET /ustaad/me/posts/{id}`, Q-U-MINE1): the full words of one of my own posts. */
export const editableMock = (): Mock =>
  get(/^\/ustaad\/me\/posts\/[^/]+$/, EditableContentDto, (c) => ({
    body: {
      kind: 'post',
      id: uuid(3001),
      version: 3,
      title: null,
      body: words(c, 'Battery terminal cleaned and tightened'),
      fixSymptom: null,
      fixCause: null,
      fixFix: null,
      pollOptions: null,
      pollLocked: false,
      media: editMedia(c),
      held: false,
      editedAt: null,
    } satisfies Out<typeof EditableContentDto>,
  }));

export function ustaadMyPostsMocks(): Mock[] {
  return [
    meMember(),
    editableMock(),
    ...mediaMocks(),
    get(/^\/ustaad\/me\/posts$/, MyContentPageDto, (c, q) => {
      if (c.state.list === 'error') return failed();
      const all = myItems(c);
      const kind = q.get('kind') ?? 'all';
      const count = (k: MyContentItem['kind']) => all.filter((i) => i.kind === k).length;
      const body: Out<typeof MyContentPageDto> = {
        items: all.filter((i) => kind === 'all' || i.kind === kind),
        nextCursor: null,
        counts: { post: count('post'), question: count('question'), answer: count('answer') },
      };
      return { body };
    }),
    {
      method: 'DELETE',
      path: /^\/ustaad\/posts\/[^/]+$/,
      schema: StatusResponse,
      reply: (): Reply => ({ body: { status: 'hidden_author' } }),
    },
  ];
}

export function ustaadMyReactionsMocks(): Mock[] {
  return [
    meMember(),
    ...mediaMocks(),
    // Taking a reaction off (the card leaves the list at once; `after=refused`: the API says no and it comes back).
    {
      method: 'DELETE',
      path: /^\/ustaad\/posts\/[^/]+\/like$/,
      schema: LikeStateResponse,
      reply: ({ c }): Reply =>
        c.state.after === 'refused' ? failed() : { body: { liked: false, likes: 11 } },
    },
    {
      method: 'DELETE',
      path: /^\/ustaad\/posts\/[^/]+\/useful$/,
      schema: UsefulStateResponse,
      reply: ({ c }): Reply =>
        c.state.after === 'refused' ? failed() : { body: { useful: false, usefulCount: 1, izzat: 0 } },
    },
    get(/^\/ustaad\/me\/reactions$/, FeedPageDto, (c, q) => {
      if (c.state.list === 'error') return failed();
      if (c.state.list === 'empty') return { body: { items: [], nextCursor: null } };
      const useful = q.get('type') === 'useful';
      const a = author(c, 1, 'Imran Khan', 'इमरान खान', 'master');
      const flags = { likedByMe: !useful, usefulByMe: useful, status: 'visible' };
      const body: Out<typeof FeedPageDto> = {
        items: [
          post(c, a, { id: uuid(3101), body: name(c, 'Weak cell found with a load test'), ...flags }),
          post(c, author(c, 2, 'Suresh Verma', 'सुरेश वर्मा'), {
            id: uuid(3102),
            kind: 'photo',
            body: name(c, 'Clutch plate wear, before and after'),
            media: [medium('image', 31)],
            ...flags,
          }),
        ],
        nextCursor: null,
      };
      return { body };
    }),
  ];
}
