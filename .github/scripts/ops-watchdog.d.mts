/** Types of the outage watchdog script (plain Node, run by GitHub Actions), for its tests in apps/api. */
export interface WatchState {
  failStreak: number;
  alerted: boolean;
  lastAlertAt: number | null;
  down: string[];
}
export interface ProbeResult {
  url: string;
  ok: boolean;
  status: number;
}
export interface WatchMessage {
  level: string;
  what: string;
  value: string;
  action: string;
}
export const DEFAULT_URLS: string[];
export const FAILS_TO_ALERT: number;
export const REMIND_MS: number;
export function probeRequest(url: string, now?: number): { target: string; method: 'GET' | 'HEAD' };
export function initialState(): WatchState;
export function parseState(text: string): WatchState;
export function nextState(
  prev: WatchState,
  results: ProbeResult[],
  now: number,
): { state: WatchState; send: null | 'down' | 'reminder' | 'up' };
export function maskPhone(n: string): string;
export function list(v: string | undefined): string[];
export function message(kind: 'down' | 'reminder' | 'up', down: string[]): WatchMessage;
export function send(
  msg: WatchMessage,
  env: Record<string, string | undefined>,
  opts?: { fetchImpl?: typeof fetch; dryRun?: boolean; out?: (line: string) => void },
): Promise<{ whatsapp: string; email: string }>;
export function main(
  argv: string[],
  env: Record<string, string | undefined>,
  opts?: { fetchImpl?: typeof fetch; out?: (line: string) => void },
): Promise<number>;
