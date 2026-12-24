/**
 * First-party event tracking (docs/specs/12-analytics-events.md, hard rule 9).
 * Events are typed by the shared registry; each is also dispatched as a `mechdost:track` DOM event
 * (tests, dev tools). After the visitor allows analytics (consent banner), `event-transport.ts` sends them to
 * `POST /v1/events` when the API is configured; the worker forwards consented events to PostHog EU (spec 12).
 * No PII in props: ids, paths and lengths only — never phone numbers, emails or names.
 */
import type { ClientEventName, ClientEvents } from '@mechdost/shared/analytics';
import { redactPath } from '@mechdost/shared/analytics-path';
import { forward } from './event-transport';
// The catalogue (names + prop shapes) lives in packages/shared so the API validates the same events
// (`CLIENT_EVENT_SCHEMAS`). Type-only import: no validator code reaches the browser bundle.

export type { ClientEventName, ClientEvents };

export interface TrackedEvent<E extends ClientEventName = ClientEventName> {
  event: E;
  props: ClientEvents[E];
  occurredAt: string;
}

export function track<E extends ClientEventName>(event: E, props: ClientEvents[E]): void {
  if (typeof window === 'undefined') return;
  // Secrets in a path segment (invite tokens) never leave this function (security review 2026-11-13).
  const safe =
    'path' in props && typeof props.path === 'string' ? { ...props, path: redactPath(props.path) } : props;
  const entry: TrackedEvent = { event, props: safe, occurredAt: new Date().toISOString() };
  window.dispatchEvent(new CustomEvent<TrackedEvent>('mechdost:track', { detail: entry }));
  // Never on a build with an API: it would sit on the device before the visitor's answer, and after a refusal.
  if (!process.env.NEXT_PUBLIC_API_URL) persistDemo(entry);
  forward(entry);
}

/**
 * The demo build has no events endpoint, so it keeps the last 500 events on this device for bug reports (user 2026-11-02:
 * "u can surely check the api for the actions i did"). No PII by construction.
 */
export const DEMO_EVENTS_KEY = 'mechdost-demo-events';
export type StoredEvent = TrackedEvent & { path: string };
const DEMO_MAX = 500;

function persistDemo(entry: TrackedEvent) {
  try {
    const raw = window.localStorage.getItem(DEMO_EVENTS_KEY);
    const list = raw ? (JSON.parse(raw) as StoredEvent[]) : [];
    list.push({ ...entry, path: redactPath(window.location.pathname) });
    window.localStorage.setItem(DEMO_EVENTS_KEY, JSON.stringify(list.slice(-DEMO_MAX)));
  } catch {
    // Storage full or blocked: the event was still forwarded.
  }
}
