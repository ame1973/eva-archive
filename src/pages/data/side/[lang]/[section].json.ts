import type { APIRoute, GetStaticPaths } from 'astro';
import { sidePoolItems, type DetailSection } from '../../../../../lib/details';
import { LANGS, type Lang } from '../../../../../lib/locale';

/**
 * Detail-sidebar random pool (/data/side/<lang>/<section>.json),
 * fetched by the runtime to shuffle fresh picks into the sidebar.
 * News is excluded: its sidebar block is latest-first, never random.
 */
const SECTIONS: DetailSection[] = [
  'codex',
  'impact',
  'collab',
  'scenes',
  'people',
];

export const getStaticPaths: GetStaticPaths = () =>
  LANGS.flatMap((lang) =>
    SECTIONS.map((section) => ({ params: { lang, section } })),
  );

export const GET: APIRoute = ({ params }) => {
  const items = sidePoolItems(
    params.section as DetailSection,
    params.lang as Lang,
  );
  return new Response(JSON.stringify(items) + '\n', {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
