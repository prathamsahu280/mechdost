/** Types of the outage watchdog script (plain Node, run by GitHub Actions), for its tests in apps/api. */
export interface WatchState {
  failStreak: number;
  alerted: boolean;
  lastAlertAt: number | null;
  down: string[];
  heals: number;
  lastHealAt: number | null;
  busyStreak: number;
  busyWarned: boolean;
}
export interface ProbeResult {
  url: string;
  ok: boolean;
  /** HTTP 429: the server answered and is busy (counted as reachable). */
  busy?: boolean;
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
export const HEAL_EVERY_MS: number;
export const HEALS_PER_INCIDENT: number;
export const HEAL_REQUEST_FILE: string;
export function shouldHeal(state: WatchState, now: number): boolean;
export function probeRequest(url: string, now?: number): { target: string; method: 'GET' | 'HEAD' };
export const BUSY_ROUNDS_TO_WARN: number;
export function nextBusy(
  prev: { busyStreak?: number; busyWarned?: boolean },
  results: { busy?: boolean }[],
): { busyStreak: number; busyWarned: boolean; warn: boolean };
export function isBusy(status: number): boolean;
export function initialState(): WatchState;
export function parseState(text: string): WatchState;
export function nextState(
  prev: WatchState,
  results: ProbeResult[],
  now: number,
): { state: WatchState; send: null | 'down' | 'reminder' | 'up' };
export function maskPhone(n: string): string;
export function list(v: string | undefined): string[];
export function message(
  kind: 'down' | 'down-heal' | 'heal' | 'reminder' | 'up' | 'busy',
  down: string[],
  busyMinutes?: number,
): WatchMessage;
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
