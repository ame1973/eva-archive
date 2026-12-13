import type { Metadata } from 'next';
import JsonLd from '../../../components/JsonLd';
import PageView from '../../../components/PageView';
import { getPage, pageJsonLdFor, pageMetadata } from '../../../lib/pages';
import news, { NEWS_PAGES } from '../../../lib/news';

/* Static pagination routes for the news view: /news/1/ ... /news/N/
   render the same news page with that initial page selected; the
   in-page category/region filter + pager behave as before.
   SEO: every paginated route canonicalises to /news/ (identical full
   list, client-side pager) and is excluded from the sitemap. */
export function generateStaticParams(): { page: string }[] {
  return Array.from({ length: NEWS_PAGES }, (_, i) => ({ page: String(i + 1) }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ page: string }>;
}): Promise<Metadata> {
  const { page } = await params;
  const base = pageMetadata('news', '/news/');
  return page === '1'
    ? base
    : { ...base, title: `Latest News (page ${page}) | EVA Archive` };
}

/* ItemList of the most recent records, linking to the original
   first-party sources. Deliberately not NewsArticle: this site
   publishes translated summaries, not the articles themselves. */
function newsItemListJsonLd(): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Latest Evangelion News',
    numberOfItems: news.length,
    itemListOrder: 'https://schema.org/ItemListOrderDescending',
    itemListElement: news.slice(0, 20).map((r, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: r.i18n.t[3],
      url: r.link,
    })),
  };
}

export default async function NewsPageRoute({
  params,
}: {
  params: Promise<{ page: string }>;
}) {
  const { page } = await params;
  const content = getPage('news')!;
  return (
    <>
      <JsonLd data={pageJsonLdFor('news')} />
      <JsonLd data={newsItemListJsonLd()} />
      <PageView view="news" html={content.html} newsPage={Number(page)} />
    </>
  );
}
