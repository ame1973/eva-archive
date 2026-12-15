import { feedResponse } from '../../lib/rss';

/* English RSS feed, statically exported as out/feed.xml. */
export const dynamic = 'force-static';

export function GET(): Response {
  return feedResponse('en');
}
