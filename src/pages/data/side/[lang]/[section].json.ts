/**
 * Detail-page sidebar pool endpoint: latest/random picks per
 * language and section, fetched lazily by the client runtime so
 * detail pages stay slim.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { sidePoolItems, type DetailSection } from '../../../../../lib/details';
import { LANGS, type Lang } from '../../../../../lib/locale';

/**
 * Detail-sidebar pool (/data/side/<lang>/<section>.json), fetched
 * by the runtime to build the lazy sidebar on slim detail pages:
 * random blocks shuffle fresh picks from the full section pool;
 * news/collaboration blocks are latest-first, so their pools are
 * only the newest few items (enough to fill the block after
 * excluding the current page), not every record.
 */
const SECTIONS: DetailSection[] = [
  'news',
  'codex',
  'impact',
  'collab',
  'scenes',
  'people',
  'games',
  'music',
];

export const getStaticPaths: GetStaticPaths = () =>
  LANGS.flatMap((lang) =>
    SECTIONS.map((section) => ({ params: { lang, section } })),
  );

export const GET: APIRoute = ({ params }) => {
  const section = params.section as DetailSection;
  const pool = sidePoolItems(section, params.lang as Lang);
  const items =
    section === 'news' || section === 'collab' ? pool.slice(0, 6) : pool;
  return new Response(JSON.stringify(items) + '\n', {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
