import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  detailRouteMetadata,
  renderDetailRoute,
} from '../../../../lib/route-pages';
import { detailItems } from '../../../../lib/details';

/* Independent detail URL per shareable collab item (SEO + share
   links). Locale forms live under app/[locale]/[view]/[id]. */
export function generateStaticParams(): { id: string }[] {
  /* Old code-id URLs are tiny post-build redirect stubs
     (scripts/generate-redirects.mjs), not Next routes. */
  return detailItems('collab').map((d) => ({ id: d.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return detailRouteMetadata('collab', id);
}

export default async function DetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const rendered = renderDetailRoute('collab', id);
  if (!rendered) notFound();
  return rendered;
}
