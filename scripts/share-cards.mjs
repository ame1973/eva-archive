import sharp from 'sharp';
import { mkdir, readFile, writeFile, copyFile, rename } from 'node:fs/promises';
import { join } from 'node:path';

const cache = '.cache/share-cards-v1';
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Pango wraps at word boundaries, falling back to glyphs for long words and CJK.
async function renderCard({ headline, section, date, lang }) {
  const font = { ja: 'JP', ko: 'KR', 'zh-Hans': 'SC', 'zh-Hant': 'TC' }[lang] || 'JP';
  const title = [...headline].slice(0, 120).join('') + ([...headline].length > 120 ? '…' : '');
  const text = await sharp({ text: {
    text: '<span foreground="#fff3de">' + escape(title) + '</span>',
    rgba: true, font: 'Noto Sans CJK ' + font + ' Bold 50',
    width: 960, wrap: 'word-char', spacing: 8,
  }}).png().toBuffer();
  const { data, info } = await sharp(text).resize({
    width: 960, height: 330, fit: 'inside', withoutEnlargement: true,
  }).png().toBuffer({ resolveWithObject: true });
  const svg = `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
    <rect width="1200" height="630" fill="#100e0c"/>
    <path fill="#ff7722" d="M0 0H1200V16H0zM72 149H1128V152H72zM72 515H1128V518H72z"/>
    <g font-family="sans-serif" font-weight="bold" font-size="36" fill="#ff7722">
      <text x="72" y="103">EVA ARCHIVE</text>
      <text x="1128" y="103" text-anchor="end">${section.toUpperCase()}</text>
      <text x="72" y="586" font-size="28">${date || ''}</text>
      <text x="1128" y="586" text-anchor="end" font-size="28">eva.huanxiang.io</text>
    </g></svg>`;
  return sharp(Buffer.from(svg)).composite([{ input: data, left: 72, top: Math.round(333 - info.height / 2) }])
    .jpeg({ quality: 82, chromaSubsampling: '4:4:4' }).toBuffer();
}

export async function buildCards(root, cards, production) {
  const dir = join(root, production ? 'data/cards' : 'og');
  await mkdir(cache, { recursive: true });
  await mkdir(dir, { recursive: true });
  const groups = new Map();
  for (const id of [...cards.keys()].sort()) {
    const prefix = id.slice(0, 2);
    if (!groups.has(prefix)) groups.set(prefix, []);
    groups.get(prefix).push(id);
  }
  // Pack by hash prefix so three retained builds fit the data Pages file budget.
  const pending = groups.entries();
  async function worker() {
    for (const [prefix, ids] of pending) {
      const chunks = [];
      for (const id of ids) {
        const file = join(cache, id + '.jpg');
        let bytes;
        try {
          bytes = await readFile(file);
        } catch {
          bytes = await renderCard(cards.get(id));
          const tmp = file + '.' + process.pid;
          await writeFile(tmp, bytes);
          await rename(tmp, file);
        }
        if (!production) {
          await copyFile(file, join(dir, id + '.jpg'));
          continue;
        }
        const header = Buffer.alloc(20);
        header.write(id, 'ascii');
        header.writeUInt32BE(bytes.length, 16);
        chunks.push(header, bytes);
      }
      if (production) await writeFile(join(dir, prefix + '.bin'), Buffer.concat(chunks));
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
}
