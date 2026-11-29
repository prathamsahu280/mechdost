/**
 * SIM-B12: the takedown form's item picker. Staff search the network's content by the author's handle or by words in
 * the text and pick the item, instead of pasting a 36-character id. Read only; city-scoped like every console read
 * (an item outside the caller's cities is simply not found); phone numbers are masked in the snippet; a private
 * message's text is never searched or shown here (its thread is read only through the audited DM route, SR-38), so a
 * message is found by its sender's handle and shown as "message from @handle".
 */
import { and, desc, eq, ilike, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { UstaadReportTarget } from '@mechdost/shared/ustaad/codes';
import { maskContactsInText } from '@mechdost/shared/ustaad/moderation';
import {
  ustaadAnswers,
  ustaadComments,
  ustaadJobs,
  ustaadMembers,
  ustaadMessages,
  ustaadPosts,
  ustaadQuestions,
} from '../../schema';
import type { Tx } from '../orders';
import type { UstaadStaff } from './moderation';

export interface TakedownCandidate {
  targetType: UstaadReportTarget;
  targetId: string;
  /** Masked first words of the text; null for a message (withheld). */
  snippet: string | null;
  authorHandle: string;
  authorName: string;
  status: string;
  createdAt: string;
}

const LIMIT = 10;

/** A user-typed word as a LIKE pattern: `%`, `_` and `\` escaped so they match themselves. */
const likePattern = (q: string, anywhere: boolean): string => {
  const safe = q.replace(/[\\%_]/g, (c) => `\\${c}`);
  return anywhere ? `%${safe}%` : `${safe}%`;
};

function cityFilter(staff: UstaadStaff, column: SQL | typeof ustaadMembers.cityId): SQL {
  if (staff.scope.all) return sql`true`;
  if (staff.scope.cityIds.length === 0) return sql`false`;
  return sql`${column} in (${sql.join(
    staff.scope.cityIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  )})`;
}

const snippetOf = (text: string | null): string | null => {
  if (!text) return null;
  const flat = maskContactsInText(text).replace(/\s+/g, ' ').trim();
  return flat.length > 120 ? `${flat.slice(0, 117)}...` : flat;
};

export async function searchUstaadTakedownItems(
  tx: Tx,
  staff: UstaadStaff,
  query: { type: Exclude<UstaadReportTarget, 'member'>; q: string },
): Promise<TakedownCandidate[]> {
  const q = query.q.trim().replace(/^@/, '');
  const byHandle = (m: typeof ustaadMembers) =>
    or(ilike(m.handle, likePattern(q, false)), ilike(m.displayName, likePattern(q, true)));
  const row = <T extends { author: string; name: string; at: Date; status: string }>(
    id: string,
    text: string | null,
    r: T,
  ): TakedownCandidate => ({
    targetType: query.type,
    targetId: id,
    snippet: snippetOf(text),
    authorHandle: r.author,
    authorName: r.name,
    status: r.status,
    createdAt: r.at.toISOString(),
  });

  switch (query.type) {
    case 'post':
    case 'story': {
      const rows = await tx
        .select({
          id: ustaadPosts.id,
          body: ustaadPosts.body,
          at: ustaadPosts.createdAt,
          status: ustaadPosts.status,
          author: ustaadMembers.handle,
          name: ustaadMembers.displayName,
        })
        .from(ustaadPosts)
        .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadPosts.authorId))
        .where(
          and(
            query.type === 'story' ? eq(ustaadPosts.kind, 'story') : ne(ustaadPosts.kind, 'story'),
            ne(ustaadPosts.status, 'removed'),
            cityFilter(staff, sql`${ustaadPosts.cityId}`),
            or(byHandle(ustaadMembers), ilike(ustaadPosts.body, likePattern(q, true))),
          ),
        )
        .orderBy(desc(ustaadPosts.createdAt))
        .limit(LIMIT);
      return rows.map((r) => row(r.id, r.body, r));
    }
    case 'comment': {
      const rows = await tx
        .select({
          id: ustaadComments.id,
          body: ustaadComments.body,
          at: ustaadComments.createdAt,
          status: ustaadComments.status,
          author: ustaadMembers.handle,
          name: ustaadMembers.displayName,
        })
        .from(ustaadComments)
        .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadComments.authorId))
        .where(
          and(
            ne(ustaadComments.status, 'removed'),
            cityFilter(staff, sql`${ustaadMembers.cityId}`),
            or(byHandle(ustaadMembers), ilike(ustaadComments.body, likePattern(q, true))),
          ),
        )
        .orderBy(desc(ustaadComments.createdAt))
        .limit(LIMIT);
      return rows.map((r) => row(r.id, r.body, r));
    }
    case 'question': {
      const rows = await tx
        .select({
          id: ustaadQuestions.id,
          title: ustaadQuestions.title,
          at: ustaadQuestions.createdAt,
          status: ustaadQuestions.status,
          author: ustaadMembers.handle,
          name: ustaadMembers.displayName,
        })
        .from(ustaadQuestions)
        .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadQuestions.askerId))
        .where(
          and(
            ne(ustaadQuestions.status, 'removed'),
            cityFilter(staff, sql`${ustaadQuestions.cityId}`),
            or(
              byHandle(ustaadMembers),
              ilike(ustaadQuestions.title, likePattern(q, true)),
              ilike(ustaadQuestions.body, likePattern(q, true)),
            ),
          ),
        )
        .orderBy(desc(ustaadQuestions.createdAt))
        .limit(LIMIT);
      return rows.map((r) => row(r.id, r.title, r));
    }
    case 'answer': {
      const rows = await tx
        .select({
          id: ustaadAnswers.id,
          body: ustaadAnswers.body,
          at: ustaadAnswers.createdAt,
          status: ustaadAnswers.status,
          author: ustaadMembers.handle,
          name: ustaadMembers.displayName,
        })
        .from(ustaadAnswers)
        .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadAnswers.authorId))
        .innerJoin(ustaadQuestions, eq(ustaadQuestions.id, ustaadAnswers.questionId))
        .where(
          and(
            ne(ustaadAnswers.status, 'removed'),
            cityFilter(staff, sql`${ustaadQuestions.cityId}`),
            or(byHandle(ustaadMembers), ilike(ustaadAnswers.body, likePattern(q, true))),
          ),
        )
        .orderBy(desc(ustaadAnswers.createdAt))
        .limit(LIMIT);
      return rows.map((r) => row(r.id, r.body, r));
    }
    case 'job': {
      const rows = await tx
        .select({
          id: ustaadJobs.id,
          title: ustaadJobs.title,
          at: ustaadJobs.createdAt,
          status: ustaadJobs.status,
          author: ustaadMembers.handle,
          name: ustaadMembers.displayName,
        })
        .from(ustaadJobs)
        .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadJobs.employerMemberId))
        .where(
          and(
            ne(ustaadJobs.status, 'removed'),
            cityFilter(staff, sql`${ustaadJobs.cityId}`),
            or(
              byHandle(ustaadMembers),
              ilike(ustaadJobs.title, likePattern(q, true)),
              ilike(ustaadJobs.description, likePattern(q, true)),
            ),
          ),
        )
        .orderBy(desc(ustaadJobs.createdAt))
        .limit(LIMIT);
      return rows.map((r) => row(r.id, r.title, r));
    }
    case 'message': {
      // Text is never searched or shown: found by the sender only.
      const rows = await tx
        .select({
          id: ustaadMessages.id,
          at: ustaadMessages.createdAt,
          author: ustaadMembers.handle,
          name: ustaadMembers.displayName,
        })
        .from(ustaadMessages)
        .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadMessages.senderId))
        .where(
          and(
            isNull(ustaadMessages.deletedAt),
            cityFilter(staff, sql`${ustaadMembers.cityId}`),
            byHandle(ustaadMembers),
          ),
        )
        .orderBy(desc(ustaadMessages.createdAt))
        .limit(LIMIT);
      return rows.map((r) => ({ ...row(r.id, null, { ...r, status: 'visible' }) }));
    }
  }
}
