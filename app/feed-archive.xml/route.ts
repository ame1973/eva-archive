import { feedResponse } from '../../lib/rss';
export const dynamic = 'force-static';
export function GET(): Response { return feedResponse('en', true); }
