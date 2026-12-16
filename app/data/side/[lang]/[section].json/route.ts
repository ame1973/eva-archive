import { sidePoolItems, type DetailSection } from '../../../../../lib/details';
import { LANGS, isLang } from '../../../../../lib/locale';

/* Detail-sidebar random pool, statically exported as
   out/data/side/<lang>/<section>.json (Astro twin:
   src/pages/data/side/[lang]/[section].json.ts). */
export const dynamic = 'force-static';

const SECTIONS: DetailSection[] = [
  'codex',
  'impact',
  'collab',
  'scenes',
  'people',
];

export function generateStaticParams() {
  return LANGS.flatMap((lang) =>
    SECTIONS.map((section) => ({ lang, section })),
  );
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lang: string; section: string }> },
): Promise<Response> {
  const { lang, section } = await params;
  if (!isLang(lang) || !SECTIONS.includes(section as DetailSection)) {
    return new Response('not found', { status: 404 });
  }
  return Response.json(sidePoolItems(section as DetailSection, lang));
}
