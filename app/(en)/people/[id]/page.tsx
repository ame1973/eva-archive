import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  detailRouteMetadata,
  renderDetailRoute,
} from '../../../../lib/route-pages';
import { detailItems } from '../../../../lib/details';

/* Independent detail URL per shareable people item (SEO + share
   links). Locale forms live under app/[locale]/[view]/[id]. */
export function generateStaticParams(): { id: string }[] {
  return detailItems('people').flatMap((d) => [{ id: d.slug }, { id: d.id }]);
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return detailRouteMetadata('people', id);
}

export default async function DetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const rendered = renderDetailRoute('people', id);
  if (!rendered) notFound();
  return rendered;
}
