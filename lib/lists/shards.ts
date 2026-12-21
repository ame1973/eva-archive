import { eva } from '../eva';
import { fetchData } from '../data-base';
import { type DateLabels } from './dates';

/* ---------------- paginated lists (news + collab) ----------------
 * List pages server-render only their first page / batch. Other
 * news pages, filtered news views, other collab category/region
 * combinations and later collab batches are fetched on
 * demand from the build-generated shards under /data/list/
 * (scripts/generate-list-shards.mjs): one language, list-card
 * fields only. */

export interface NewsShardItem {
  id: string;
  slug: string;
  cat: string;
  regions: string[];
  searchIdx: number | null;
  image: string | null;
  /** Earliest source date (card date); eventPeriod is separate. */
  publishedAt: string;
  releaseAt?: string | null;
  publishedStatus: string;
  eventPeriod: { start: string; end?: string | null } | null;
  title: string;
  short: string;
  points: string[];
  /** Natural cover size [w, h] for width/height attributes. */
  imageSize: [number, number] | null;
}

/* Items are stored once per language in blocks; the manifest maps
   each category x region filter to ordered item positions and
   carries the shared labels (scripts/generate-list-shards.mjs). */
export interface NewsManifest {
  perPage: number;
  total: number;
  pages: number;
  blockSize: number;
  filters: Record<string, number[]>;
  jump: Record<string, { page: number; id: string }>;
  /* Year -> contiguous [start, end) position slice in listing
     order; the year filter intersects with the category x
     region positions instead of shipping a third dimension. */
  years?: Record<string, [number, number]>;
  labels: {
    cat: Record<string, string>;
    region: Record<string, string>;
    date: DateLabels;
  };
}

export interface CollabShardItem {
  id: string;
  slug: string;
  cat: string;
  regions: string[];
  searchIdx: number | null;
  unconfirmed: boolean;
  publishedAt: string | null;
  releaseAt?: string | null;
  publishedStatus: string;
  eventPeriod: { start: string; end?: string | null } | null;
  title: string;
  org: string;
  short: string;
  /* At most the first two images (list cards never show more);
     imageTotal is the record's full image count for the "+N"
     badge. The rest live on the detail page. */
  images: { src: string; strip: number; alt: string; size: [number, number] | null }[];
  imageTotal: number;
}

export interface CollabManifest {
  batchSize: number;
  total: number;
  /* Ordered item positions per combined category x region
     filter, keyed "<category>-<region>" ('all' = unrestricted
     on that side). Items themselves are stored once in
     items.json, not duplicated per filter combination. */
  filters: Record<string, number[]>;
  jump: Record<string, { key: string; batch: number; id: string }>;
  labels: {
    org: string;
    src: string;
    unconf: string;
    region: Record<string, string>;
    date: DateLabels;
  };
}

/* Shard items are tuples (field order in
   scripts/generate-list-shards.mjs); decode once at fetch. */
type PeriodTuple = [string, string | null] | null;
const decodePeriod = (period: PeriodTuple) =>
  period ? { start: period[0], end: period[1] } : null;

export function decodeNewsItem(tuple: unknown[]): NewsShardItem {
  return {
    id: tuple[0] as string,
    slug: tuple[1] as string,
    cat: tuple[2] as string,
    regions: tuple[3] as string[],
    searchIdx: tuple[4] as number | null,
    image: tuple[5] as string | null,
    publishedAt: tuple[6] as string,
    releaseAt: tuple[7] as string | null,
    eventPeriod: decodePeriod(tuple[8] as PeriodTuple),
    publishedStatus: tuple[9] as string,
    title: tuple[10] as string,
    short: tuple[11] as string,
    points: tuple[12] as string[],
    imageSize: (tuple[13] as [number, number] | null) ?? null,
  };
}

export function decodeCollabItem(tuple: unknown[]): CollabShardItem {
  return {
    id: tuple[0] as string,
    slug: tuple[1] as string,
    cat: tuple[2] as string,
    regions: tuple[3] as string[],
    searchIdx: tuple[4] as number | null,
    unconfirmed: tuple[5] as boolean,
    publishedAt: tuple[6] as string | null,
    releaseAt: tuple[7] as string | null,
    publishedStatus: tuple[8] as string,
    eventPeriod: decodePeriod(tuple[9] as PeriodTuple),
    title: tuple[10] as string,
    org: tuple[11] as string,
    short: tuple[12] as string,
    images: (
      tuple[13] as [string, number, string, [number, number] | null][]
    ).map(([src, strip, alt, size]) => ({ src, strip, alt, size: size ?? null })),
    imageTotal:
      (tuple[14] as number) ??
      (tuple[13] as [string, number, string][]).length,
  };
}

const shardCache = new Map<string, Promise<unknown>>();

export function fetchShard<T>(path: string): Promise<T> {
  let cached = shardCache.get(path) as Promise<T> | undefined;
  if (!cached) {
    cached = fetchData(path).then((r) => {
      if (!r.ok) throw new Error(`shard ${path}: ${r.status}`);
      return r.json() as Promise<T>;
    });
    /* A failed shard must be retryable, not cached forever. */
    cached.catch(() => shardCache.delete(path));
    shardCache.set(path, cached);
  }
  return cached;
}

/* Manifest filters/jump are language-independent and stored once
   in shared.json; the per-language manifest carries only labels
   and paging metadata (scripts/generate-list-shards.mjs). */
export async function loadListManifest<T>(section: 'news' | 'collab'): Promise<T> {
  const [shared, local] = await Promise.all([
    fetchShard<Record<string, unknown>>(`list/${section}/shared.json`),
    fetchShard<Record<string, unknown>>(
      `list/${section}/${eva.lang}/manifest.json`,
    ),
  ]);
  return { ...shared, ...local } as T;
}
