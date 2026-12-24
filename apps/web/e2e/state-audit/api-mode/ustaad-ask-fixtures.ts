/**
 * The Mechanic Network's Ask list and ask page (`/ustaad/ask`, `/ustaad/ask/new`): a question in every state the list can show,
 * a closed one included, and the member's own answer to "may questions be asked" (admin switch `posts.types.question`).
 */
import { MeResponseDto } from '@mechdost/shared/ustaad/dto/members';
import type { QuestionCard } from '@mechdost/shared/ustaad/dto/qa';
import { QuestionListResponse } from '@mechdost/shared/ustaad/dto/responses';
import type { AuditCase } from '../cases.ts';
import type { Mock } from './mock-api.ts';
import { get, iso, long, LONG_EN, LONG_HI, MEMBER, uuid, type Out } from './ustaad-member-fixtures.ts';

/** A member while questions are on or switched off. */
export const askMember = (canAsk: boolean): Mock =>
  get(/^\/ustaad\/me$/, MeResponseDto, () => ({
    body: { member: MEMBER, staffPreview: false, canAnswer: false, canAsk } satisfies Out<
      typeof MeResponseDto
    >,
  }));

const ASKER: QuestionCard['asker'] = {
  id: uuid(402),
  handle: 'sonu_rpr',
  displayName: 'Sonu Verma',
  displayNameHi: 'सोनू वर्मा',
  level: 'naya',
  track: 'ustaad',
};

/** One question a state: nobody answered, answered, solved, closed without and with answers. */
export function questionStates(c: AuditCase): QuestionCard[] {
  const hi = c.locale === 'hi';
  const one = (
    n: number,
    code: string,
    en: string,
    words: string,
    status: string,
    answers: number,
  ): QuestionCard => ({
    id: uuid(410 + n),
    code,
    title: `${hi ? words : en}${long(c) ? ` ${hi ? LONG_HI : LONG_EN}` : ''}`,
    hasVoice: false,
    segmentCode: 'two_wheeler',
    workCode: 'engine',
    safetyTag: null,
    status,
    answers,
    asker: ASKER,
    mine: false,
    savedByMe: false,
    createdAt: iso(60 * 24 * n),
  });
  return [
    one(1, 'UQ-RPR-2026-AAAAB2', 'Activa jerks on pickup', 'एक्टिवा पिकअप पर झटका मारती है', 'open', 0),
    one(2, 'UQ-RPR-2026-AAAAC2', 'Clutch slips when hot', 'गर्म होने पर क्लच फिसलता है', 'answered', 2),
    one(3, 'UQ-RPR-2026-AAAAD2', 'Horn works only sometimes', 'हॉर्न कभी-कभी बजता है', 'solved', 3),
    one(70, 'UQ-RPR-2026-AAAAE2', 'Chain noise after service', 'सर्विस के बाद चेन की आवाज़', 'closed', 0),
    one(75, 'UQ-RPR-2026-AAAAF2', 'Headlight goes dim', 'हेडलाइट धीमी हो जाती है', 'closed', 2),
  ];
}

export function ustaadAskMocks(c: AuditCase): Mock[] {
  return [
    askMember(c.state.asking !== 'paused'),
    get(/^\/ustaad\/questions$/, QuestionListResponse, () => ({
      body: { items: c.state.list === 'empty' ? [] : questionStates(c), nextCursor: null },
    })),
  ];
}
