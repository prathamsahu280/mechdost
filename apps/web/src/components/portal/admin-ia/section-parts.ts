/**
 * Tab codes (`?tab=`) of the admin screens: what the address, the Home rows, the search (Ctrl+K) and shared links name.
 * Codes, never translated. The search's table (`lib/admin-search-places.ts`) is held equal to these by a test.
 */
export const ORDER_PARTS = [
  'needs',
  'awaiting',
  'done',
  'delivered',
  'rejected',
  'cancelled',
  'returned',
] as const;

export const PARTNER_PARTS = ['list', 'invites', 'prices', 'agreement', 'history'] as const;

export const NOTIFICATION_TABS = ['whatsapp', 'emails', 'notices', 'campaigns'] as const;

export const SERVICE_VIEWS = ['needs_routing', 'awaiting', 'active', 'closed'] as const;
export const GARAGE_TABS = ['flags', 'odometer', 'photos', 'parts', 'papers'] as const;
export const CHATBOT_TABS = ['suggestions', 'answers', 'notes'] as const;
/** Partner applications: what waits for a decision, and what has one. */
export const APPLICATION_TABS = ['waiting', 'decided'] as const;
