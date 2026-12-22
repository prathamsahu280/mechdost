import { useSelectedLayoutSegment } from 'next/navigation';

/**
 * The partner and admin portals (`/admin…`, `/partner/…`, either language) and the Ustaad Network (`/ustaad…`, spec
 * 23: its own bottom tabs, one tab bar per screen). Shopper-only floating and navigation UI stays out of them: the
 * assistant, the compare tray, the bottom tab bar and the cart (QA 2026-11-14: U10, lifecycle 6, U16). `/partners`
 * (the public "work with us" pages) is not a portal.
 *
 * Read from the route that rendered, not from the address (founder 2026-12-22): on a hidden `/admin` the page is the
 * site's 404, and it keeps the same tab bar, cart and assistant as the 404 of any other address. Only for components
 * the locale layout renders (the segment is the layout's own child).
 */
const PORTALS: readonly (string | null)[] = ['admin', 'partner', 'ustaad', 'garage'];

export const usePortalRoute = (): boolean => PORTALS.includes(useSelectedLayoutSegment());
