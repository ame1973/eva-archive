import fs from 'node:fs';
import { contentHtml } from './detail-records.mjs';

// Keep the DOM order used by the random panel, scene jumps and the quiz.
const dir = new URL('../data/i18n/', import.meta.url);
const dict = {};
for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.json'))) {
  Object.assign(dict, JSON.parse(fs.readFileSync(new URL(file, dir), 'utf8')));
}

function strings(key) {
  const values = dict[key];
  if (values?.length !== 8) throw new Error('Missing scene translations for ' + key);
  return values;
}

const scenes = [];
const cards = contentHtml('scenes').matchAll(/<article class="scene"[\s\S]*?<\/article>/g);
for (const [card] of cards) {
  const id = card.match(/data-i18n="(sc\d+)\.src"/)[1];
  const line = card.match(/<blockquote\b[^>]*>([^<]+)<\/blockquote>/)?.[1];
  const src = strings(id + '.src');
  const zh = strings(id + '.zh');
  scenes.push({
    id,
    searchIdx: Number(card.match(/data-search-idx="(\d+)"/)[1]),
    spoiler: card.includes('<p class="zh spoil">'),
    img: card.match(/<img src="([^"]+)"/)?.[1] ?? null,
    alt: strings(card.match(/data-i18n-alt="([^"]+)"/)[1]),
    src,
    quote: src.map(() => line ?? ''),
    zh,
    ctx: strings(id + '.ctx'),
    copy: line ? strings(id + '.copy') : zh.map((text, i) => text + ' — ' + src[i]),
  });
}
if (!scenes.length || new Set(scenes.map((scene) => scene.id)).size !== scenes.length) {
  throw new Error('Empty or duplicate scene IDs');
}
fs.writeFileSync(new URL('../data/scenes.json', import.meta.url), JSON.stringify(scenes));
