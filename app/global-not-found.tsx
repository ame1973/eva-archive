/**
 * Global 404 for unmatched URLs. With two root layouts (English
 * app/(en)/ and locale app/[locale]/) Next has no single layout to
 * render a top-level not-found inside, so this file provides its
 * own document. Unknown paths redirect home — the original
 * single-page site fell back to the home view for any unrecognised
 * hash — preserving a legacy #view/sub hash for the shell to
 * honour; the home page's preferences-init script then lands
 * readers with a saved language in that language.
 */
export default function GlobalNotFound() {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>EVA ARCHIVE</title>
        <meta name="robots" content="noindex" />
        <style>{'html{background:#050505}'}</style>
        <script
          dangerouslySetInnerHTML={{
            __html: "location.replace('/' + location.hash);",
          }}
        />
      </head>
      <body />
    </html>
  );
}
