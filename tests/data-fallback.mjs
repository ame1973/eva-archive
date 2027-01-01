import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const old = 'https://data.cdn.huanxiang.io/v1/00000000';
const latest = 'https://data.cdn.huanxiang.io/v1/11111111';
const originalFetch = globalThis.fetch;
globalThis.__EVA_DATA_BASE__ = old;
const { promise: gate, resolve: release } = Promise.withResolvers();
const requests = [];
globalThis.fetch = async (url) => {
  requests.push(url);
  if (url.endsWith('/current.json')) return Response.json({ version: '11111111' });
  if (url.startsWith(latest + '/')) return Response.json({ version: '11111111' });
  if (url === old + '/b.json') await gate;
  return new Response(null, { status: 404 });
};
const { fetchData, cachedJson } = await import(pathToFileURL(resolve('lib/data-base.ts')).href);
const first = fetchData('a.json');
const second = fetchData('b.json');
await first;
release();
const statuses = (await Promise.all([first, second])).map(r => r.status);
let attempts = 0;
globalThis.fetch = async () => ++attempts === 1
  ? new Response(null, { status: 503 })
  : Response.json([1, 2]);
await assert.rejects(cachedJson('test.json'));
const firstRead = cachedJson('test.json', rows => rows.length);
assert.equal(firstRead, cachedJson('test.json'));
assert.equal(await firstRead, 2);
assert.equal(attempts, 2);
globalThis.fetch = originalFetch;
delete globalThis.__EVA_DATA_BASE__;
assert.equal(requests.filter(url => url.endsWith('/current.json')).length, 1);
assert.deepEqual(statuses, [200, 200], 'Both requests should retry the retired version');
