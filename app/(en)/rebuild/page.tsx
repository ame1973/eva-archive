import type { Metadata } from 'next';
import { renderViewRoute, viewRouteMetadata } from '../../../lib/route-pages';

/* English /rebuild/ — a static folder per view (rather than a dynamic
   segment) so the unprefixed English routes never collide with the
   /[locale]/ routes at the same level. The same view in the other
   seven languages is app/[locale]/[view]/page.tsx. */
export const metadata: Metadata = viewRouteMetadata('rebuild');

export default function Page() {
  return renderViewRoute('rebuild');
}
