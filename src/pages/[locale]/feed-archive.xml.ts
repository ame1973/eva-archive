import type { APIRoute, GetStaticPaths } from 'astro';
import { feedResponse } from '../../../lib/rss';
import { PREFIXED_LANGS, type Lang } from '../../../lib/locale';

/* Locale archive RSS feeds (/<locale>/feed-archive.xml). */
export const getStaticPaths: GetStaticPaths = () =>
  PREFIXED_LANGS.map((locale) => ({ params: { locale } }));

export const GET: APIRoute = ({ params }) =>
  feedResponse(params.locale as Lang, true);
