import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import type { ReactNode } from 'react';
import SiteShell from '../components/SiteShell';
/* Original stylesheets, verbatim and in the original order
   (components/content/features are placeholder comments; all rules
   live in base.css). */
import './styles/base.css';
import './styles/components.css';
import './styles/content.css';
import './styles/features.css';

/* Head metadata carried over from the original index.html. Per-view
   title/description/share image are set by each route's
   generateMetadata (English default) and re-applied in the reader's
   language by the shell runtime, as the original metaUpdate did. */
export const metadata: Metadata = {
  metadataBase: new URL('https://eva.huanxiang.io'),
  title: 'EVA Archive',
  description:
    'EVA Archive: an unofficial Evangelion information site covering the TV series (1995), the original films (1997) and the four Rebuild films (2007–2021) — story guides, episode guides, characters, codex, iconic scenes, music, latest news and official channels, in eight languages.',
  keywords:
    'EVA,EVA資訊站,EVA Archive,資訊,非官方,新世紀福音戰士,Neon Genesis Evangelion,エヴァンゲリオン,劇情解析,人物解析,逐集導讀,使徒,初號機,綾波麗,明日香,碇真嗣,人類補完計劃,死海文書,生命之樹,朗基努斯之槍,莉莉絲,舊劇場版,新劇場版,名場面,名台詞,庵野秀明,王立宇宙軍,藍寶石之謎,新哥斯拉,新超人,新幪面超人',
  robots: 'index,follow,max-image-preview:large',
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
      'An unofficial Evangelion information site: story and episode guides, characters, codex, iconic scenes, music, latest news and official channels for the TV series, original films and Rebuild films.',
    locale: 'en_US',
    alternateLocale: ['zh_HK', 'yue_HK', 'zh_CN', 'ja_JP', 'ko_KR', 'es_ES', 'fr_FR'],
    images: [
      {
        url: '/assets/images/img-3e59a0d16d.jpg',
        width: 1200,
        height: 630,
        alt: 'EVA 資訊站：明日香在貳號機駕駛艙內的劇照與標題',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'EVA Archive',
    description:
      'An unofficial Evangelion information site: story and episode guides, characters, codex, iconic scenes, music, latest news and official channels.',
    images: ['/assets/images/img-3e59a0d16d.jpg'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'dark',
  themeColor: '#050505',
};

const JSON_LD =
  '{"@context":"https://schema.org","@type":"WebSite","name":"EVA Archive","alternateName":["EVA 資訊站","エヴァ情報サイト","EVA 정보 사이트"],"inLanguage":["en","zh-Hant","yue","zh-Hans","ja","ko","es","fr"],"description":"EVA Archive: an unofficial Evangelion information site covering the TV series, original films and Rebuild films — story and episode guides, characters, codex, iconic scenes, music, latest news and official channels. Not affiliated with khara, GAINAX or other official bodies.","about":{"@type":"TVSeries","name":"新世紀福音戰士","alternateName":["Neon Genesis Evangelion","新世紀エヴァンゲリオン"]},"hasPart":[{"@type":"WebPage","name":"About"},{"@type":"WebPage","name":"Story Chapters"},{"@type":"WebPage","name":"TV Episode Guide"},{"@type":"WebPage","name":"Rebuild Films Guide"},{"@type":"WebPage","name":"Where to Watch & Versions"},{"@type":"WebPage","name":"Angels, EVAs, Organisations & Locations"},{"@type":"WebPage","name":"Character Analysis"},{"@type":"WebPage","name":"Iconic Scenes & Lines"},{"@type":"WebPage","name":"Music & Playlist"},{"@type":"WebPage","name":"EVA Quiz"},{"@type":"WebPage","name":"Analysis"},{"@type":"WebPage","name":"Religious & Philosophical Symbols"},{"@type":"WebPage","name":"Hideaki Anno’s Works"},{"@type":"WebPage","name":"Manga & Spin-offs"},{"@type":"WebPage","name":"Trivia & Behind the Scenes"},{"@type":"WebPage","name":"Sources & Verification"},{"@type":"WebPage","name":"Official Channels"},{"@type":"WebPage","name":"Latest News"}]}';

/* Verbatim from the original js/preferences-init.js: apply saved
   font size / language to <html> before first paint. */
const PREFERENCES_INIT =
  "try{var _f=localStorage.getItem('eva-font-size');if(_f==='small'||_f==='large')document.documentElement.setAttribute('data-font',_f);var _l=localStorage.getItem('eva-lang');if(['zh-Hant','yue','zh-Hans','en','ja','ko','es','fr'].indexOf(_l)<0)_l='en';document.documentElement.lang=_l;document.documentElement.setAttribute('data-lang',_l);}catch(e){document.documentElement.lang='en';}";

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@700;900&family=Noto+Sans+SC:wght@400;500;700&family=Noto+Serif+SC:wght@700;900&family=Noto+Sans+JP:wght@400;500;700&family=Noto+Serif+JP:wght@700;900&family=Noto+Sans+KR:wght@400;500;700&family=Noto+Serif+KR:wght@700;900&family=Share+Tech+Mono&display=swap"
          rel="stylesheet"
        />
        <link rel="preload" as="image" href="/assets/images/img-36f73e5194.webp" fetchPriority="high" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON_LD }}
        />
        <Script id="preferences-init" strategy="beforeInteractive">
          {PREFERENCES_INIT}
        </Script>
      </head>
      <body>
        <SiteShell>{children}</SiteShell>
      </body>
    </html>
  );
}
