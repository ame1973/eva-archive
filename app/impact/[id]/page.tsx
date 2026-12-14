import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import JsonLd from '../../../components/JsonLd';
import PageView from '../../../components/PageView';
import {
  detailItems,
  detailJsonLd,
  detailMetadata,
  detailPageHtml,
  getDetail,
} from '../../../lib/details';

/* Independent detail URL per shareable impact item (SEO + share links). */
export function generateStaticParams(): { id: string }[] {
  return detailItems('impact').map((d) => ({ id: d.id }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const item = getDetail('impact', id);
  return item ? detailMetadata(item) : {};
}

export default async function DetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = getDetail('impact', id);
  if (!item) notFound();
  return (
    <>
      <JsonLd data={detailJsonLd(item)} />
      <PageView view="impact" html={detailPageHtml(item)} />
    </>
  );
}
