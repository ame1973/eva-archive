import type { Metadata } from 'next';
import JsonLd from '../components/JsonLd';
import PageView from '../components/PageView';
import { getPage, pageJsonLdFor, pageMetadata } from '../lib/pages';

export const metadata: Metadata = pageMetadata('home');

export default function HomePage() {
  const page = getPage('home')!;
  return (
    <>
      <JsonLd data={pageJsonLdFor('home')} />
      <PageView view="home" html={page.html} />
    </>
  );
}
