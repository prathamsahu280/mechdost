import type { SpriteKind } from '@/components/ui/kind-tile';
import type { ServiceTypeIcon } from '@mechdost/shared/service-types';

/**
 * The admin's icon names (`SERVICE_TYPE_ICONS`, stored in the DB, never renamed) as drawings of the category sprite
 * (Phosphor fill, `public/icons/category-icons.svg`): the same soft 3D squircle as the shop and home categories
 * (decisions 2026-12-20). Where a category drawing fits (tyre, battery, brake, oil drop, car) it is reused.
 */
export const SERVICE_ICONS: Readonly<Record<ServiceTypeIcon, SpriteKind>> = {
  'clipboard-list': 'clipboard',
  droplet: 'lubricant',
  disc: 'brake',
  'battery-charging': 'battery',
  'circle-dot': 'tyre',
  'scan-search': 'inspect',
  snowflake: 'snowflake',
  'move-horizontal': 'alignment',
  zap: 'lightning',
  cog: 'gear',
  hammer: 'hammer',
  sparkles: 'sparkle',
  plug: 'plug',
  wrench: 'wrench',
  gauge: 'gauge',
  car: 'vehicle4w',
};
