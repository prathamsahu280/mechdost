import { defineMachine } from './machine';

export const CAMPAIGN_STATUSES = ['draft', 'ready', 'sending', 'paused', 'done', 'stopped'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/**
 * A WhatsApp campaign (founder 2026-12-25; spec 10 "Campaigns"). `draft` has no list yet, `ready` has one. Only a person starts or
 * resumes one; the system pauses it when something looks wrong and closes it when everybody was written to. `stopped` is for good.
 * Not in the `state` barrel: that one ships to every page.
 */
export const waCampaignMachine = /* @__PURE__ */ defineMachine(
  'wa_campaign',
  CAMPAIGN_STATUSES,
  ['done', 'stopped'],
  [
    { from: 'draft', to: 'ready', by: ['admin', 'system'] },
    { from: 'draft', to: 'stopped', by: ['admin', 'system'] },
    { from: 'ready', to: 'sending', by: ['admin'] },
    { from: 'ready', to: 'stopped', by: ['admin', 'system'] },
    { from: 'sending', to: 'paused', by: ['admin', 'system'] },
    { from: 'sending', to: 'done', by: ['system'] },
    { from: 'sending', to: 'stopped', by: ['admin', 'system'] },
    { from: 'paused', to: 'sending', by: ['admin'] },
    { from: 'paused', to: 'stopped', by: ['admin', 'system'] },
  ],
);
