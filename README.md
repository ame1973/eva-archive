<p align="center">
  <img src="public/assets/images/logo.png" alt="EVA Archive" width="120">
</p>

# EVA Archive

[Website](https://eva.huanxiang.io/) · [Development guide](docs/development.md) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/ame1973/eva-archive/issues)

EVA Archive is an unofficial, non-commercial reference site for *Neon Genesis
Evangelion*, the original theatrical releases and *Rebuild of Evangelion*.
It brings episode guides, character profiles and a searchable record of
announcements and collaborations together in seven languages.

The site uses Astro and TypeScript to generate static HTML. You can run it
locally with Node.js and npm.

## Explore the archive

- **Watching for the first time?** Compare the [release versions](https://eva.huanxiang.io/watch/),
  follow the [26 TV episodes](https://eva.huanxiang.io/episodes/) or read the
  [Rebuild film guide](https://eva.huanxiang.io/rebuild/). Spoilers are visible
  by default. Use the toolbar to hide marked plot details.
- **Looking up a scene or character?** Follow the [character relationships](https://eva.huanxiang.io/people/),
  identify an Angel or EVA in the [codex](https://eva.huanxiang.io/codex/),
  or find the episode behind a [scene or line](https://eva.huanxiang.io/scenes/).
- **Researching the franchise?** Browse [news](https://eva.huanxiang.io/news/),
  [collaborations](https://eva.huanxiang.io/collab/) and [cultural impact](https://eva.huanxiang.io/impact/).
  Individual records link to their sources.

The browser stores reading preferences and bookmarks locally. You can export
bookmarks as JSON and import them on another device. Importing merges both
collections.

## Languages and feeds

[English](https://eva.huanxiang.io/) · [繁體中文](https://eva.huanxiang.io/zh-Hant/) · [简体中文](https://eva.huanxiang.io/zh-Hans/) · [日本語](https://eva.huanxiang.io/ja/) · [한국어](https://eva.huanxiang.io/ko/) · [Español](https://eva.huanxiang.io/es/) · [Français](https://eva.huanxiang.io/fr/)

Each language has a [recent updates feed](https://eva.huanxiang.io/feed.xml)
and an [archive feed](https://eva.huanxiang.io/feed-archive.xml) with the latest 500 items.
English uses the root URL. The other six languages use a locale prefix,
as in [`/ja/feed.xml`](https://eva.huanxiang.io/ja/feed.xml).

## Quick start

Use Node.js 26 to match [`.nvmrc`](.nvmrc) and CI. The minimum supported
version is listed in [`package.json`](package.json).

```sh
git clone https://github.com/ame1973/eva-archive.git
cd eva-archive
npm ci
npm run dev
```

Open the local URL printed by Astro. The development server generates the
search index, translations and bookmark data before startup. Local builds
read this data from the same origin and work without deployment credentials.

### Build and preview

```sh
npm run build
npm run preview
```

The build writes the static site to `dist/`. Run `npm test` and
`npm run check:links` against that output. The [development guide](docs/development.md)
covers browser tests, project structure and deployment.

## Contributing

Bug reports, source corrections, translations and code changes are welcome.
For a correction, include the page URL, language, proposed wording and a
source where applicable. See the [contributing guide](CONTRIBUTING.md) for
the editorial process and pull request checks.

## License

This repository uses separate licenses for code and content:

| Material | License |
| --- | --- |
| Site code (`src/`, `lib/`, `scripts/`, `tests/`, build tooling) | [MIT](LICENSE) |
| Original editorial content and data (`data/`, `content/`, translations, summaries, compilation) | [CC BY-SA 4.0](LICENSE-CONTENT.md) |
| Evangelion artwork, stills, logos, quoted dialogue, product/event/collaboration images, source articles | Not licensed; rights remain with their respective holders |
| Fonts and dependencies | Their own licenses (fonts: SIL Open Font License 1.1) |

The "EVA Archive" name and logo are not licensed. See
[LICENSE](LICENSE) and [LICENSE-CONTENT.md](LICENSE-CONTENT.md) for the
exact scope.

EVA Archive is independent of khara, GAINAX and other rights holders.
Rights holders can request removal through the [issue tracker](https://github.com/ame1973/eva-archive/issues).
