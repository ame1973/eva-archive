import fs from 'node:fs';
import { writeChanged } from './generated-files.mjs';
import { contentCards } from './detail-records.mjs';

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
for (const { id, searchIdx, spoiler, image, altKey, quote: line } of contentCards('scenes')) {
  const src = strings(id + '.src');
  const zh = strings(id + '.zh');
  scenes.push({
    id,
    searchIdx,
    spoiler,
    img: image,
    alt: strings(altKey),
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
writeChanged(new URL('../data/scenes.json', import.meta.url), JSON.stringify(scenes), true);
