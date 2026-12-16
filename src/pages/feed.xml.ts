import type { APIRoute } from 'astro';
import { feedResponse } from '../../lib/rss';

/* English RSS feed (/feed.xml); locale feeds are
   src/pages/[locale]/feed.xml.ts. */
export const GET: APIRoute = () => feedResponse('en');
