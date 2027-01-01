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
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const localized = z.array(z.string()).length(8);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/* Partial dates (YYYY, YYYY-MM) where only that precision is
   confirmed. */
const partialDate = z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/);

/* Date model (see lib/dates.ts): publishedAt is the
   earliest source date, shown on cards and used for
   sorting/RSS/sitemap; eventPeriod is the separate event run
   and must never be used as the publish date. There is no
   legacy date field. Sources carry their own publishedAt
   (null = unconfirmed, never invented), and publishedStatus
   records how certain the earliest date is. */
const eventPeriod = z
  .object({
    start: partialDate,
    end: partialDate.nullable().optional(),
  })
  .nullable();
const publishedStatus = z.enum(['confirmed', 'provisional', 'unconfirmed']);
const sources = z.array(
  z.object({
    href: z.string(),
    label: z.string(),
    publishedAt: partialDate.nullable(),
  }),
);

const news = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './data/news' }),
  schema: z.object({
    id: z.string().min(1),
    /* News always carries a full publish date. */
    publishedAt: isoDate,
    releaseAt: isoDate.nullable().optional(),
    /* Last substantive content update; sitemap lastmod only. */
    updatedAt: isoDate.nullable().optional(),
    /* Site first-published date, stamped at creation from
       2026-12-20 on; absent on older records. Article
       structured-data datePublished only. */
    addedAt: isoDate.nullable().optional(),
    publishedStatus,
    eventPeriod,
    /* Single-venue physical public event venue (news only);
       presence asserts Event structured-data eligibility. */
    eventVenue: z
      .object({
        name: z.string().min(1),
        streetAddress: z.string().min(1),
        addressLocality: z.string().min(1),
        addressRegion: z.string().optional(),
        postalCode: z.string().optional(),
        addressCountry: z.string().regex(/^[A-Z]{2}$/),
      })
      .nullable()
      .optional(),
    organizer: z
      .object({
        name: z.string().min(1),
        url: z.string().optional(),
      })
      .nullable()
      .optional(),
    eventStatus: z
      .enum(['scheduled', 'cancelled', 'postponed', 'rescheduled'])
      .nullable()
      .optional(),
    sources,
    related: z.array(z.string()).optional(),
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
    images: z
      .array(z.object({ src: z.string(), altKey: z.string() }))
      .optional(),
    coverage: z
      .object({
        sourceImages: z.number().int(),
        detailsChecked: z.boolean(),
        imagesOmitted: z.string().optional(),
      })
      .optional(),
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
    gameArchive: z.boolean().optional(),
    partners: z.array(z.string().min(1)).optional(),
    /* Collab publish date may be partial or unconfirmed (null). */
    publishedAt: partialDate.nullable(),
    releaseAt: isoDate.nullable().optional(),
    /* Last substantive content update; sitemap lastmod only. */
    updatedAt: isoDate.nullable().optional(),
    /* Site first-published date, stamped at creation from
       2026-12-20 on; absent on older cards. Article
       structured-data datePublished only. */
    addedAt: isoDate.nullable().optional(),
    publishedStatus,
    eventPeriod,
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
    stages: z.array(z.object({
      id: z.string(),
      heading: z.number().int().positive(),
      date: isoDate.optional(),
      news: z.array(z.string()).optional(),
    })).optional(),
    images: z.array(
      z.object({
        src: z.string(),
        alt: z.string(),
        altKey: z.string(),
        strip: z.number().int(),
        stage: z.string().optional(),
      }),
    ),
    sources,
    related: z.array(z.string()).optional(),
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
