import { vehicleKind } from '@/lib/picture-frame';
import { ITEM_ICON_ART } from './item-placeholder';

/**
 * The vehicle type's line drawing for inline use beside text (job rows, pickers, workshop cards): the same drawings as
 * the duotone set and the placeholders (decisions 2026-12-02 "No emoji as icons"; it replaced the scooter, rickshaw and car emoji).
 * Decorative: the label next to it names the type.
 */
export function VehicleIcon({
  type,
  size = 16,
  className = '',
}: {
  type: string;
  /** On the UI icon scale (16 / 18 / 20 / 24). */
  size?: 16 | 18 | 20 | 24;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`inline-block shrink-0 align-[-0.15em] ${className}`}
    >
      {ITEM_ICON_ART[vehicleKind(type)]}
    </svg>
  );
}
