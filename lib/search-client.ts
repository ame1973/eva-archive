import { fetchDataJson } from './data-base';
import { decodeSearchShard, type SearchEntry, type SearchEntryTuple } from './search-entry';
import { createRanker } from './search-rank';

interface Manifest { preview?: string; shards: string[] }

export class SearchClient {
  readonly entries = new Map<number, SearchEntry>();
  readonly loaded = new Set<string>();
  manifest?: Manifest;
  loading = false;
  incomplete = false;
  year = '';
  private worker?: Worker;
  private fallback?: ReturnType<typeof createRanker>;
  private serial = 0;
  private retry = false;
  private result?: { key: string; ids: number[] | null };
  private revision = 0;

  constructor(private lang: string, private render: () => void) {
    try {
      this.worker = new Worker(new URL('./search-worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({data}) => {
        if (data.id !== this.serial || !this.result) return;
        this.result.ids = data.ids;
        this.render();
      };
      this.worker.onerror = () => {
        this.worker?.terminate();
        this.worker = undefined;
        this.result = undefined;
        this.render();
      };
    } catch {
      // Worker creation can be blocked by browser policy.
    }
  }

  dispose() {
    this.worker?.terminate();
    this.render = () => {};
  }

  matches(query: string, sort: string) {
    const key = JSON.stringify([query, sort, this.revision]);
    if (this.result?.key === key) return this.result.ids;
    if (!this.entries.size) return [];
    if (!this.worker) {
      if (!this.fallback) {
        this.fallback = createRanker();
        this.fallback.add([...this.entries.values()]);
      }
      return (this.result = { key, ids: this.fallback.rank(query, sort) }).ids;
    }
    this.result = { key, ids: null };
    this.worker.postMessage({ id: ++this.serial, query, sort });
    return null;
  }

  private async read(name: string) {
    const rows = await fetchDataJson<SearchEntryTuple[]>(`search/${this.lang}/${name}`, 'search');
    const entries = decodeSearchShard(rows);
    for (const entry of entries) this.entries.set(entry.idx, entry);
    this.worker?.postMessage({ entries });
    this.fallback?.add(entries);
  }

  async load() {
    if (this.loading) { this.retry = true; return; }
    if (this.manifest && this.loaded.size === this.manifest.shards.length) return;
    this.loading = true;
    try {
      let hasPreview = this.entries.size > 0;
      if (!this.manifest) {
        this.manifest = await fetchDataJson<Manifest>(`search/${this.lang}/manifest.json`, 'search');
        if (this.manifest.preview) {
          try {
            await this.read(this.manifest.preview);
            hasPreview = true;
            this.revision++;
            this.render();
            // Give the first results a chance to paint before the full text arrives.
            await new Promise(resolve => setTimeout(resolve, 180));
          } catch { /* Full shards also cover all preview entries. */ }
        }
      }
      const queue = this.manifest.shards.filter(name => !this.loaded.has(name));
      const run = async () => {
        while (queue.length) {
          const priority = queue.indexOf(this.year + '.json');
          const [name] = queue.splice(Math.max(0, priority), 1);
          try {
            await this.read(name);
            this.loaded.add(name);
            if (name === this.year + '.json' || this.loaded.size === 1 && !hasPreview) {
              this.revision++;
              this.render();
            }
          } catch { /* Missing shards remain queued for the next query. */ }
        }
      };
      await Promise.all([run(), run(), run()]);
      this.incomplete = this.loaded.size < this.manifest.shards.length;
    } catch {
      this.incomplete = true;
    } finally {
      this.loading = false;
      this.revision++;
      this.render();
      if (this.retry) { this.retry = false; void this.load(); }
    }
  }
}
