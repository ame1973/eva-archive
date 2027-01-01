/**
 * Base URL for the build-generated JSON data (search shards, list
 * shards, bookmark metadata, detail-sidebar pools).
 *
 * Production builds embed DATA_BASE at build time (astro.config.mjs
 * reads the DATA_BASE environment variable, set by the Pages
 * workflow to the versioned data CDN directory for this deploy,
 * e.g. https://data.cdn.huanxiang.io/v1/<hash>). Without it — local
 * development and CI — data is fetched from the same-origin /data/
 * tree the build generated into dist/, exactly as before.
 *
 * A versioned fetch that answers 404 (an old cached page pointing
 * at a data version that has since been retired) falls back once:
 * /v1/current.json names the current version, and the request is
 * retried against it. Any other failure keeps the caller's
 * existing error handling.
 */
declare const __EVA_DATA_BASE__: string;

export const DATA_BASE: string =
  typeof __EVA_DATA_BASE__ !== 'undefined' ? __EVA_DATA_BASE__ : '';

/* The version this page actually reads from; updated when the
   current.json fallback lands on a newer version, so later
   fetches go straight there instead of 404ing first. */
let activeBase = DATA_BASE;

/** URL for a data file, e.g. dataUrl('search/en/manifest.json'). */
export function dataUrl(path: string): string {
  return activeBase ? `${activeBase}/${path}` : `/data/${path}`;
}

/** current.json URL for a versioned base, or null if unversioned. */
export function currentJsonUrl(base: string): string | null {
  const match = base.match(/^(.*\/v1)\/[a-f0-9]+$/);
  return match ? `${match[1]}/current.json` : null;
}

/** Versioned base for `hash` under the same /v1/ root as `base`. */
export function versionedBase(base: string, hash: string): string | null {
  if (!/^[a-f0-9]{8,64}$/.test(hash)) return null;
  const match = base.match(/^(.*\/v1)\/[a-f0-9]+$/);
  return match ? `${match[1]}/${hash}` : null;
}

let currentBasePromise: Promise<string | null> | null = null;

function resolveCurrentBase(): Promise<string | null> {
  currentBasePromise ??= (async () => {
    const url = currentJsonUrl(DATA_BASE);
    if (!url) return null;
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      const body = (await response.json()) as { version?: unknown };
      return typeof body.version === 'string'
        ? versionedBase(DATA_BASE, body.version)
        : null;
    } catch {
      return null;
    }
  })();
  /* A failed lookup may succeed later; do not cache the failure. */
  void currentBasePromise.then((base) => {
    if (!base) currentBasePromise = null;
  });
  return currentBasePromise;
}

/**
 * Fetch a data file by its path under the data root
 * (e.g. 'list/news/en/manifest.json'), with the one-time
 * retired-version fallback described above. Callers keep their
 * own !response.ok handling.
 */
export async function fetchData(path: string): Promise<Response> {
  const requestedBase = activeBase;
  const response = await fetch(dataUrl(path));
  if (response.status !== 404 || !DATA_BASE) return response;
  const current = await resolveCurrentBase();
  if (!current || current === requestedBase) return response;
  const retry = await fetch(`${current}/${path}`);
  if (retry.ok) activeBase = current;
  return retry;
}

/** fetchData + JSON decode; throws on a non-OK response. */
export async function fetchDataJson<T>(
  path: string,
  label: string,
): Promise<T> {
  const response = await fetchData(path);
  if (!response.ok) throw new Error(`${label} ${response.status}`);
  return response.json() as Promise<T>;
}

const decoded = new Map<string, Promise<unknown>>();

/** Immutable data. Each path has a single decoder owned by its consumer. */
export function cachedJson<T, Raw = T>(path: string, decode?: (rows: Raw) => T): Promise<T> {
  const key = dataUrl(path);
  const cached = decoded.get(key);
  if (cached) return cached as Promise<T>;
  const pending = decode ? fetchDataJson<Raw>(path, path).then(decode) : fetchDataJson<T>(path, path);
  decoded.set(key, pending);
  pending.catch(() => decoded.delete(key));
  return pending;
}
