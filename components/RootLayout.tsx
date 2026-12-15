import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import type { ReactNode } from 'react';
import SiteShell from './SiteShell';
import ServiceWorker from './ServiceWorker';
import type { Lang } from '../lib/locale';
import { absoluteLanguageAlternates } from '../lib/seo';
import { LATEST_NEWS_DATE } from '../lib/news';
/* Original stylesheets, verbatim and in the original order
   (components/content/features are placeholder comments; all rules
   live in base.css). */
import '../app/styles/fonts.css';
import '../app/styles/base.css';
import '../app/styles/components.css';
import '../app/styles/content.css';
import '../app/styles/features.css';

/* Head metadata carried over from the original index.html. Per-view
   title/description/share image, canonical and hreflang alternates
   are set by each route's generateMetadata in that route's
   language and re-applied by the shell runtime on language switch,
   as the original metaUpdate did. */
export const ROOT_METADATA: Metadata = {
  metadataBase: new URL('https://eva.huanxiang.io'),
  title: 'EVA Archive',
  description:
    'EVA Archive: an unofficial Evangelion archive covering the TV series (1995), the original films (1997) and the four Rebuild films (2007–2021) — story guides, episode guides, characters, codex, iconic scenes, music, latest news and official channels, in eight languages.',
  keywords:
    'EVA,EVA檔案,EVA Archive,資訊,非官方,新世紀福音戰士,Neon Genesis Evangelion,エヴァンゲリオン,劇情解析,人物解析,逐集導讀,使徒,初號機,綾波麗,明日香,碇真嗣,人類補完計劃,死海文書,生命之樹,朗基努斯之槍,莉莉絲,舊劇場版,新劇場版,名場面,名台詞,庵野秀明,王立宇宙軍,藍寶石之謎,新哥斯拉,新超人,新幪面超人',
  robots: 'index,follow,max-image-preview:large',
  appleWebApp: { capable: true, title: 'EVA Archive', statusBarStyle: 'black-translucent' },
  alternates: {
    canonical: '/',
    languages: absoluteLanguageAlternates('/'),
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-32.png', type: 'image/png', sizes: '32x32' },
      { url: '/favicon-16.png', type: 'image/png', sizes: '16x16' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    type: 'website',
    siteName: 'EVA Archive',
    title: 'EVA Archive',
    description:
      'An unofficial Evangelion archive: story and episode guides, characters, codex, iconic scenes, music, latest news and official channels for the TV series, original films and Rebuild films.',
    locale: 'en_US',
    alternateLocale: ['zh_HK', 'yue_HK', 'zh_CN', 'ja_JP', 'ko_KR', 'es_ES', 'fr_FR'],
    images: [
      {
        url: '/assets/images/og-en.png',
        width: 1200,
        height: 630,
        alt: 'EVA Archive',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'EVA Archive',
    description:
      'An unofficial Evangelion archive: story and episode guides, characters, codex, iconic scenes, music, latest news and official channels.',
    images: ['/assets/images/og-en.png'],
  },
};

const FONT_HREF: Record<Lang, string> = {
  en: 'https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700;900&display=swap',
  'zh-Hant':
    'https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@700;900&display=swap',
  yue: 'https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@700;900&display=swap',
  'zh-Hans':
    'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&family=Noto+Serif+SC:wght@700;900&display=swap',
  ja: 'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&family=Noto+Serif+JP:wght@700;900&display=swap',
  ko: 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&family=Noto+Serif+KR:wght@700;900&display=swap',
  es: 'https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700;900&display=swap',
  fr: 'https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700;900&display=swap',
};

export const ROOT_VIEWPORT: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'dark',
  themeColor: '#050505',
};

const JSON_LD =
  '{"@context":"https://schema.org","@type":"WebSite","name":"EVA Archive","alternateName":["EVA 檔案","EVA 档案","EVA アーカイブ","EVA 아카이브","Archivo EVA","Archives EVA"],"inLanguage":["en","zh-Hant","yue","zh-Hans","ja","ko","es","fr"],"description":"EVA Archive: an unofficial Evangelion archive covering the TV series, original films and Rebuild films — story and episode guides, characters, codex, iconic scenes, music, latest news and official channels. Not affiliated with khara, GAINAX or other official bodies.","about":{"@type":"TVSeries","name":"新世紀福音戰士","alternateName":["Neon Genesis Evangelion","新世紀エヴァンゲリオン"]},"hasPart":[{"@type":"WebPage","name":"About"},{"@type":"WebPage","name":"Story Chapters"},{"@type":"WebPage","name":"TV Episode Guide"},{"@type":"WebPage","name":"Rebuild Films Guide"},{"@type":"WebPage","name":"Where to Watch & Versions"},{"@type":"WebPage","name":"Angels, EVAs, Organisations & Locations"},{"@type":"WebPage","name":"Character Analysis"},{"@type":"WebPage","name":"Iconic Scenes & Lines"},{"@type":"WebPage","name":"Music & Playlist"},{"@type":"WebPage","name":"EVA Quiz"},{"@type":"WebPage","name":"Analysis"},{"@type":"WebPage","name":"Religious & Philosophical Symbols"},{"@type":"WebPage","name":"Hideaki Anno’s Works"},{"@type":"WebPage","name":"Manga & Spin-offs"},{"@type":"WebPage","name":"Trivia & Behind the Scenes"},{"@type":"WebPage","name":"Sources & Verification"},{"@type":"WebPage","name":"Official Channels"},{"@type":"WebPage","name":"Latest News"}]}';

/* Language/font before first paint (extends the original
   js/preferences-init.js): a locale prefix in the URL wins and is
   remembered; /en/... redirects to the unprefixed English URL;
   an unprefixed URL with a saved non-English language redirects to
   that language's equivalent URL, so old links keep landing in the
   reader's language. Unknown paths are left for the not-found
   route. */
const PREFERENCES_INIT = [
  "try{var _f=localStorage.getItem('eva-font-size');",
  "if(_f==='small'||_f==='large')document.documentElement.setAttribute('data-font',_f);}catch(e){}",
  "try{var _seg=location.pathname.split('/').filter(Boolean)[0]||'';",
  "var _pre=['zh-Hant','yue','zh-Hans','ja','ko','es','fr'];var _lang='en';",
  "if(_pre.indexOf(_seg)>=0){_lang=_seg;try{localStorage.setItem('eva-lang',_lang);}catch(e){}}",
  "else if(_seg==='en'){var _rest=location.pathname.slice(3)||'/';",
  "if(_rest.charAt(0)!=='/')_rest='/'+_rest;",
  "location.replace(_rest+location.search+location.hash);}",
  "else{var _saved=null;try{_saved=localStorage.getItem('eva-lang');}catch(e){}",
  "if(_pre.indexOf(_saved)>=0){_lang=_saved;",
  "var _known=/^\\/$|^\\/(?:about|news|bookmarks|official|story|episodes|rebuild|watch|codex|people|scenes|music|quiz|analysis|symbols|pilgrimage|anno|manga|impact|collab|behind|sources)\\/$|^\\/(?:news|codex|impact|collab|scenes|people)\\/[a-z0-9-]+\\/$/;",
  "if(/^\\/news\\/[0-9]+\\/$/.test(location.pathname))location.replace('/'+_lang+'/news/'+location.search+location.hash);",
  "else if(_known.test(location.pathname))location.replace('/'+_lang+(location.pathname==='/'?'/':location.pathname)+location.search+location.hash);}}",
  "document.documentElement.lang=_lang;",
  "document.documentElement.setAttribute('data-lang',_lang);",
  "}catch(e){document.documentElement.lang='en';}",
].join('');

/**
 * Shared root document for the two root layouts: app/(en)/layout.tsx
 * (English, unprefixed URLs) and app/[locale]/layout.tsx (the seven
 * prefixed languages). Each language server-renders its own shell
 * (nav/toolbar/footer) in that language, so the first paint is
 * already in the reader's language — previously one shared layout
 * always rendered the shell in English and the client swapped it
 * after hydration, flashing English on every full-page navigation.
 */
export default function RootLayout({
  lang,
  children,
}: Readonly<{ lang: Lang; children: ReactNode }>) {
  return (
    <html lang={lang} data-lang={lang} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* Only this language's families: loading TC+SC+JP+KR on every
            page was a render-blocking stylesheet for fonts most
            readers never use. CJK serif headings keep their face;
            Latin pages keep the TC serif for CJK names/quotes. */}
        <link href={FONT_HREF[lang]} rel="stylesheet" />
        <link
          rel="alternate"
          type="application/rss+xml"
          title="EVA Archive RSS"
          href={lang === 'en' ? '/feed.xml' : `/${lang}/feed.xml`}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON_LD }}
        />
        <Script id="preferences-init" strategy="beforeInteractive">
          {PREFERENCES_INIT}
        </Script>
      </head>
      <body>
        <SiteShell initialLang={lang} latestNewsDate={LATEST_NEWS_DATE}>{children}</SiteShell>
        <ServiceWorker />
        <script
          defer
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon='{"token": "e39f52014d76465b882ba416f86095c4"}'
        />
      </body>
    </html>
  );
}
