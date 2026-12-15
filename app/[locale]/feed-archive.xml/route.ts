import { PREFIXED_LANGS, type Lang } from '../../../lib/locale';
import { feedResponse } from '../../../lib/rss';
export const dynamic = 'force-static';
export const dynamicParams = false;
export function generateStaticParams(): { locale: Lang }[] {
  return PREFIXED_LANGS.map((locale) => ({ locale }));
}
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }): Promise<Response> {
  const { locale } = await params;
  return feedResponse(locale as Lang, true);
}
