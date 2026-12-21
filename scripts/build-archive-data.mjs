import { cp, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createServer } from 'vite';
import { buildCards } from './share-cards.mjs';

// Run the same TypeScript endpoints as Astro without rendering HTML.
async function writeEndpoint(server, root, route) {
  const endpoint = await server.ssrLoadModule('/src/pages/' + route + '.ts');
  for (const { params } of await endpoint.getStaticPaths()) {
    const file = join(root, route.replace(/\[(\w+)\]/g, (_, name) => params[name]));
    const response = await endpoint.GET({ params });
    if (!response.ok) throw new Error(file + ' returned ' + response.status);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, new Uint8Array(await response.arrayBuffer()));
  }
}

export async function buildArchiveData(root, { stage = false, production = false } = {}) {
  const server = await createServer({
    configFile: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    if (stage) {
      await cp('public/data', join(root, 'data'), { recursive: true });
      await writeEndpoint(server, root, 'data/side/[lang]/[section].json');
      await writeEndpoint(server, root, 'data/quiz/[lang].json');
    }
    const { shareCards } = await server.ssrLoadModule('/lib/details/metadata.ts');
    await buildCards(root, shareCards(), production);
  } finally {
    await server.close();
  }
}
