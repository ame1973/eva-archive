// Keep shared source snapshots alive across sequential generator dependencies.
for (const name of ['scenes', 'bookmarks', 'news-dict', 'runtime-dict', 'search-shards', 'list-shards']) {
  const start = performance.now();
  await import('./generate-' + name + '.mjs');
  console.log('[generate] ' + name + ' ' + Math.round(performance.now() - start) + ' ms');
}
