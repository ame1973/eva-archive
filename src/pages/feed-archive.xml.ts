import type { APIRoute } from 'astro';
import { feedResponse } from '../../lib/rss';

/* English archive RSS feed (/feed-archive.xml): latest 500 published items. */
export const GET: APIRoute = () => feedResponse('en', true);
