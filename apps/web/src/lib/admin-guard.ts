import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { adminHidden } from './admin-hidden';
import { STAFF_HINT } from './signed-in-hint';

/**
 * First line of the admin layout, of every admin page and of its `generateMetadata` (Next renders them in parallel, the
 * SIM-B1 lesson): no staff hint → the site's 404. Second line behind `proxy.ts`; never an auth boundary.
 */
export async function guardAdminPage(): Promise<void> {
  if (adminHidden((await cookies()).get(STAFF_HINT)?.value)) notFound();
}
