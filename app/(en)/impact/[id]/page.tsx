import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  collabRedirectMetadata,
  detailRouteMetadata,
  isMovedCollabId,
  renderCollabRedirect,
  renderDetailRoute,
} from '../../../../lib/route-pages';
import { detailItems } from '../../../../lib/details';

/* Independent detail URL per shareable impact item (SEO + share
   links). Locale forms live under app/[locale]/[view]/[id]. */
export function generateStaticParams(): { id: string }[] {
  /* Old code-id and moved-collab URLs are tiny post-build
     redirect stubs (scripts/generate-redirects.mjs). */
  return detailItems('impact').map((d) => ({ id: d.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return isMovedCollabId(id)
    ? collabRedirectMetadata(id)
    : detailRouteMetadata('impact', id);
}

export default async function DetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (isMovedCollabId(id)) return renderCollabRedirect(id);
  const rendered = renderDetailRoute('impact', id);
  if (!rendered) notFound();
  return rendered;
}
