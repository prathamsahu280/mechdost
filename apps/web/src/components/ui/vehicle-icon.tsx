import { ICON_SPRITE } from '@/lib/icon-tones';
import { vehicleKind } from '@/lib/picture-frame';

/**
 * The vehicle type's glyph for inline use beside text (job rows, pickers): the same drawing as the category icon set
 * (sprite, Phosphor fill; decisions 2026-12-02 "No emoji as icons", it replaced the scooter, rickshaw and car emoji),
 * in the text colour. Decorative unless `announce` is set.
 */
export function VehicleIcon({
  type,
  size = 16,
  className = '',
  announce = false,
}: {
  type: string;
  /** On the UI icon scale (16 / 18 / 20 / 24). */
  size?: 16 | 18 | 20 | 24;
  className?: string;
  /**
   * Where the icon is the only marker of the type (job rows), screen readers also hear the code (2W / 3W / 4W; codes
   * stay Latin on /hi).
   */
  announce?: boolean;
}) {
  const icon = (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      fill="currentColor"
      className={`inline-block shrink-0 align-[-0.15em] ${className}`}
    >
      <use href={`${ICON_SPRITE}#${vehicleKind(type)}`} />
    </svg>
  );
  return announce ? (
    <>
      {icon}
      <span className="sr-only">{type}</span>
    </>
  ) : (
    icon
  );
}
