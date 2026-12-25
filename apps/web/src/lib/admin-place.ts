import type { AdminSection } from './sections';

/** One place of the admin the search can open: a screen, a tab of it, a settings category or one single setting. */
export interface AdminPlace {
  /** Stable code (`orders`, `customers.tab.cod`, `settings.cat.payments`): the recent list and the event carry it. */
  id: string;
  section: AdminSection;
  kind: 'screen' | 'tab' | 'category' | 'item';
  title: string;
  /** The screen's name for a place inside it. */
  parent: string | null;
  /** Without the language prefix. */
  href: string;
  keywords: readonly string[];
}
