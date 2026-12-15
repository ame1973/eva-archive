import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { newsRouteMetadata, renderNewsRoute } from '../../../../lib/route-pages';
import { NEWS_PAGES } from '../../../../lib/news';
import { detailItems } from '../../../../lib/details';

/* Static pagination routes for the news view: /news/1/ ... /news/N/
   render the same news page with that initial page selected; the
   in-page category/region filter + pager behave as before.
   SEO: every paginated route canonicalises to /news/ (identical full
   list, client-side pager) and is excluded from the sitemap.
   Locale forms live under app/[locale]/[view]/[id]. */
export function generateStaticParams(): { page: string }[] {
  /* Pagination numbers plus one detail route per news record
     (/news/<id>/, SEO + share links landing on the item itself). */
  return [
    ...Array.from({ length: NEWS_PAGES }, (_, i) => ({ page: String(i + 1) })),
    ...detailItems('news').flatMap((d) => [{ page: d.slug }, { page: d.id }]),
  ];
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ page: string }>;
}): Promise<Metadata> {
  const { page } = await params;
  return newsRouteMetadata(page);
}

export default async function NewsPageRoute({
  params,
}: {
  params: Promise<{ page: string }>;
}) {
  const { page } = await params;
  const rendered = renderNewsRoute(page);
  if (!rendered) notFound();
  return rendered;
}
