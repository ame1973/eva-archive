import type { APIRoute } from 'astro';
import { feedResponse } from '../../lib/rss';

/* English archive RSS feed (/feed-archive.xml): every detail page. */
export const GET: APIRoute = () => feedResponse('en', true);
