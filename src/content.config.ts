/**
 * Content Collections over the existing record files.
 *
 * The data layer is unchanged: one JSON file per record in
 * data/news/ and data/collab/, loaded at build time by lib/news.ts
 * and lib/collab.ts for rendering. These collections validate every
 * record against a schema at build time (a malformed record fails
 * the build instead of shipping), and the route generators assert
 * the collection counts/ids against the lib data flow.
 *
 * Localised strings are eight-element arrays in dictionary order:
 * [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr].
 */
import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const localized = z.array(z.string()).length(8);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/* Date rule (lib/dates.ts): publishedAt is the earliest source
   date, shown on cards and used for sorting/RSS/sitemap;
   eventPeriod is the separate event run and must never be used
   as the publish date. */
const eventPeriod = z.object({
  start: isoDate.optional(),
  end: isoDate.optional(),
  label: localized.optional(),
});

const news = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './data/news' }),
  schema: z.object({
    id: z.string().min(1),
    /* Legacy name for publishedAt (earliest source date). */
    date: isoDate,
    publishedAt: isoDate.optional(),
    eventPeriod: eventPeriod.optional(),
    category: z.enum([
      'new',
      'stream',
      'event',
      'food',
      'live',
      'goods',
      'official',
    ]),
    regions: z.array(z.string()),
    search: z.string(),
    image: z.string().nullable(),
    link: z.string(),
    source: z.string(),
    i18n: z
      .object({
        date: localized,
        t: localized,
        short: localized,
        full: localized,
        d: localized,
      })
      // Optional point lists (p1..p4) and any future suffixes must
      // still be eight-language string arrays.
      .catchall(localized),
  }),
});

const collab = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './data/collab' }),
  schema: z.object({
    id: z.string().min(1),
    publishedAt: isoDate.optional(),
    eventPeriod: eventPeriod.optional(),
    category: z.enum([
      'brands',
      'fashion',
      'games',
      'travel',
      'products',
      'events',
    ]),
    order: z.number().int(),
    regions: z.array(z.string()),
    search: z.string(),
    searchIdx: z.number().int(),
    unconfirmed: z.boolean(),
    titleFallback: z.string(),
    images: z.array(
      z.object({
        src: z.string(),
        alt: z.string(),
        altKey: z.string(),
        strip: z.number().int(),
      }),
    ),
    sources: z.array(
      z.object({
        href: z.string(),
        label: z.string(),
      }),
    ),
    extraCloseDiv: z.boolean().optional(),
    i18n: z
      .object({
        t: localized,
        o: localized,
        s: localized,
        p: localized,
        alt: localized,
      })
      // Optional extra image alt text (alt2) etc.
      .catchall(localized),
  }),
});

export const collections = { news, collab };
