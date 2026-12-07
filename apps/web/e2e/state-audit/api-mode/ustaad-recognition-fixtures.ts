/**
 * Typed fixtures of the area leaderboard and Ustaad of the Month pages (founder 2026-12-08; spec 23 § 9.7, § 9.8) for
 * the API-mode audit. Bodies carry the shared schemas the screens parse with. Sample names only.
 *
 * Row states: leaderboard `board=list|empty|unlisted|error`; month `winners=list|empty|error`,
 * `award=asked|granted|none`; every row `stress=long-text` for long en and hi names.
 */
import {
  BoardCitiesDto,
  BoardDto,
  MonthHistoryDto,
  MyMonthAwardDto,
} from '@mechdost/shared/ustaad/dto/recognition';
import type { AuditCase } from '../cases.ts';
import type { Mock } from './mock-api.ts';
import { LONG_EN, LONG_HI, failed, get, long, meMember, uuid, type Out } from './ustaad-member-fixtures.ts';

const RAIPUR = { code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' };

function row(c: AuditCase, n: number, name: string, nameHi: string, hunar: number) {
  return {
    rank: n,
    hunar,
    member: {
      id: uuid(300 + n),
      handle: `member_${String(n)}`,
      displayName: long(c) ? `${name} ${LONG_EN}` : name,
      displayNameHi: long(c) ? `${nameHi} ${LONG_HI}` : nameHi,
      track: 'ustaad' as const,
      level: 'pakka' as const,
      verified: true,
      official: false,
      areaLabel: 'Pandri',
      areaLabelHi: 'पंडरी',
      photoMediaId: null,
    },
  };
}

export function ustaadLeaderboardMocks(): Mock[] {
  return [
    meMember(),
    get(/^\/ustaad\/leaderboard\/cities$/, BoardCitiesDto, () => ({
      body: {
        items: [RAIPUR, { code: 'BHI', name: 'Bhilai', nameHi: 'भिलाई' }],
        mine: 'RPR',
      } satisfies Out<typeof BoardCitiesDto>,
    })),
    get(/^\/ustaad\/leaderboard$/, BoardDto, (c, q) => {
      if (c.state.board === 'error') return failed();
      const items =
        c.state.board === 'empty'
          ? []
          : [
              row(c, 1, 'Ramesh Sahu', 'रमेश साहू', 84),
              row(c, 2, 'Suresh Verma', 'सुरेश वर्मा', 61),
              row(c, 3, 'Anil Yadav', 'अनिल यादव', 40),
              row(c, 4, 'Raju Nishad', 'राजू निषाद', 22),
            ];
      return {
        body: {
          period: q.get('period') === 'all' ? 'all' : 'month',
          month: q.get('period') === 'all' ? null : '2026-12',
          city: RAIPUR,
          area: q.get('pin') ? { pin: '492001', label: 'Pandri', labelHi: 'पंडरी' } : null,
          items,
          nextCursor: null,
          me:
            c.state.board === 'unlisted'
              ? { rank: null, hunar: 0, reason: 'no_directory_consent' }
              : { rank: 4, hunar: 22, reason: null },
          minHunar: 1,
          areaMissing: false,
        } satisfies Out<typeof BoardDto>,
      };
    }),
  ];
}

export function ustaadMonthMocks(): Mock[] {
  return [
    meMember(),
    get(/^\/ustaad\/me\/month-award$/, MyMonthAwardDto, (c) => ({
      body: {
        award:
          c.state.award === 'none'
            ? null
            : {
                id: uuid(400),
                month: '2026-11',
                city: RAIPUR,
                coins: 500,
                consent: c.state.award === 'granted' ? 'granted' : 'asked',
                version: 1,
              },
      } satisfies Out<typeof MyMonthAwardDto>,
    })),
    get(/^\/ustaad\/month\/winners$/, MonthHistoryDto, (c) => {
      if (c.state.winners === 'error') return failed();
      const items =
        c.state.winners === 'empty'
          ? []
          : [
              {
                awardId: uuid(401),
                month: '2026-11',
                city: RAIPUR,
                shownName: long(c) ? `Ramesh Sahu ${LONG_EN}` : 'Ramesh Sahu',
                shownNameHi: long(c) ? `रमेश साहू ${LONG_HI}` : 'रमेश साहू',
                initialsOnly: false,
                memberId: uuid(301),
                photoMediaId: null,
                level: 'pakka' as const,
              },
              {
                awardId: uuid(402),
                month: '2026-10',
                city: RAIPUR,
                shownName: 'S. V.',
                shownNameHi: 'सु. व.',
                initialsOnly: true,
                memberId: null,
                photoMediaId: null,
                level: 'naya' as const,
              },
            ];
      return { body: { items, nextCursor: null } satisfies Out<typeof MonthHistoryDto> };
    }),
  ];
}
