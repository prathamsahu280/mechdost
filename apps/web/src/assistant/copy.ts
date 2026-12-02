import type { Intent } from './intents';

/** Server-translated strings and localised links for the assistant (no i18n runtime in the browser). */
export interface AssistantCopy {
  launcher: string;
  title: string;
  subtitle: string;
  greeting: string;
  placeholder: string;
  send: string;
  close: string;
  you: string;
  bot: string;
  note: string;
  suggestionsLabel: string;
  suggestions: { intent: Exclude<Intent, 'fallback' | 'contact'>; label: string }[];
  answers: Record<Intent, { text: string; action?: { label: string; href: string; external?: boolean } }>;
  /** Page language (sent to the API; the reply still follows the language the person writes in). */
  locale: 'en' | 'hi';
  /** "Contact support on WhatsApp" button under a hand-off. */
  whatsapp: { label: string; href: string };
  helpful: string;
  notHelpful: string;
  voteThanks: string;
  voteLabel: string;
  error: string;
  retry: string;
  answering: string;
  cardsLabel: string;
  /** Name of the message log (distinct from the dialog's title). */
  conversationLabel: string;
  freeTag: string;
}
