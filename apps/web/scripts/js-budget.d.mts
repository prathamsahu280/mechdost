/** Types for the shared JS measurement (`js-budget.mjs`), so the real-build table is type-checked. */
import type { Browser } from '@playwright/test';

export interface PageWeight {
  path: string;
  status: number;
  own: { path: string; url: string; kb: number }[];
  later: { path: string; url: string; kb: number }[];
  ownKb: number;
  laterKb: number;
}
export const BUDGET_KB: number;
export function overBudget(rows: readonly PageWeight[]): string[];
export function reportOnlyUntil(value: string | undefined, now: number): { active: boolean; why: string };
export const PAGES: readonly { demo: string; real?: string }[];
export function measurePage(browser: Browser, base: string, path: string): Promise<PageWeight>;
export function summary(m: PageWeight): string;
export function weighReadyPages(
  base: string,
  dist: string,
): Promise<{ path: string; status: number; ownKb: number }[]>;
