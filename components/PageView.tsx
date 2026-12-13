/**
 * Server-renders one view's verbatim partial HTML; the client
 * PageRuntime wires its interactions after mount.
 */
import PageRuntime from './PageRuntime';

interface PageViewProps {
  view: string;
  html: string;
  newsPage?: number;
}

export default function PageView({ view, html, newsPage }: PageViewProps) {
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <PageRuntime view={view} newsPage={newsPage} />
    </>
  );
}
