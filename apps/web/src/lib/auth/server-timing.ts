/**
 * The API's own split of a sign-in (`Server-Timing` on successful `POST /v1/auth/password` answers, 2026-12-02), for
 * the `auth_timing` event: how much of the browser's wait was our server and which step inside it.
 */
const STAGES = {
  total: 'srvMs',
  rl: 'srvRateMs',
  bot: 'srvBotMs',
  db: 'srvDbMs',
  pw: 'srvPwMs',
  stf: 'srvStaffMs',
  sess: 'srvSessionMs',
  tok: 'srvTokenMs',
} as const;

export type ServerTimingProps = Partial<Record<(typeof STAGES)[keyof typeof STAGES], number>>;

/** `name;dur=12.3, …` → `{ name: 12.3 }`; entries without a usable duration are skipped. */
export function parseServerTiming(header: string | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!header) return out;
  for (const entry of header.split(',')) {
    const [name, ...params] = entry.trim().split(';');
    const dur = params.map((p) => p.trim()).find((p) => p.startsWith('dur='));
    const ms = dur ? Number(dur.slice(4)) : Number.NaN;
    if (name && /^[a-z]{1,8}$/.test(name) && Number.isFinite(ms) && ms >= 0) out[name] = ms;
  }
  return out;
}

/** The known stages as whole-millisecond event props. */
export function serverTimingProps(map: Record<string, number>): ServerTimingProps {
  const out: ServerTimingProps = {};
  for (const [name, prop] of Object.entries(STAGES)) {
    const ms = map[name];
    if (ms !== undefined) out[prop] = Math.min(600_000, Math.round(ms));
  }
  return out;
}
