import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LANGS } from '../lib/config.ts';

const modules = new Set([
  'client', 'boot', 'page-runtime', 'preload-helper', 'pwa', 'bookmarks',
  'storage', 'offline', 'lists', 'image-rows', 'share', 'data-base', 'i18n',
  'locale', 'eva', 'icons', 'cdn-image', ...LANGS,
]);

export async function writeOfflineAssets(root) {
  const files = (await readdir(join(root, '_astro'))).sort();
  const core = files.filter((name) => {
    const match = name.match(/^([\w-]+)\.[\w-]+\.js$/);
    return match && modules.has(match[1]);
  }).map((name) => '/_astro/' + name);
  const manifest = JSON.stringify(core);
  const worker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  const version = createHash('sha256')
    .update(worker)
    .update(files.join('/'))
    .update(manifest)
    .update(await readFile(join(root, 'offline.html')))
    .digest('hex').slice(0, 12);
  await writeFile(join(root, 'offline-assets.json'), manifest);
  await writeFile(join(root, 'sw.js'), worker
    .replace('__EVA_VERSION__', version)
    .replace('/* build:core */ []', manifest));
}
