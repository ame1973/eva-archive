import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import JsonLd from '../../components/JsonLd';
import PageView from '../../components/PageView';
import { getPage, pageJsonLdFor, pageMetadata } from '../../lib/pages';
import { VIEWS } from '../../lib/navigation';

/* One static route per view (home is app/page.tsx). */
export function generateStaticParams(): { view: string }[] {
  return VIEWS.filter((v) => v !== 'home').map((view) => ({ view }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ view: string }>;
}): Promise<Metadata> {
  const { view } = await params;
  return pageMetadata(view);
}

export default async function ViewPage({
  params,
}: {
  params: Promise<{ view: string }>;
}) {
  const { view } = await params;
  const page = getPage(view);
  if (!page) notFound();
  return (
    <>
      <JsonLd data={pageJsonLdFor(view)} />
      <PageView view={view} html={page.html} />
    </>
  );
}
