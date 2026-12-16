import type { APIRoute, GetStaticPaths } from 'astro';
import { feedResponse } from '../../../lib/rss';
import { PREFIXED_LANGS, type Lang } from '../../../lib/locale';

/* Locale RSS feeds (/<locale>/feed.xml). */
export const getStaticPaths: GetStaticPaths = () =>
  PREFIXED_LANGS.map((locale) => ({ params: { locale } }));

export const GET: APIRoute = ({ params }) =>
  feedResponse(params.locale as Lang);
