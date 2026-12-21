/**
 * Natural image size from the file header (WebP/JPEG/PNG), cached
 * per path. Server-only. Cards carry width/height attributes so
 * the browser reserves the natural ratio before the lazy image
 * loads, and the client row-sync (lib/page-runtime.ts) reads the
 * same attributes to equalise image-area heights per row. Both list shards and static pages use this lookup.
 */
import fs from 'node:fs';
import path from 'node:path';
import cdnImageSizes from '../data/cdn-image-sizes.json' with { type: 'json' };

/* Images served from the CDN shards have no local file to read a
 * header from; their 1600px derivative dimensions are recorded in
 * data/cdn-image-sizes.json (keyed by image id) when the image is
 * ingested. The shard generator carries the same lookup. */
const CDN_SIZES = cdnImageSizes as unknown as Record<
  string,
  [number, number]
>;

const imageSizeCache = new Map<string, [number, number] | null>();

export function imageSize(src: string): [number, number] | null {
  const cached = imageSizeCache.get(src);
  if (cached !== undefined) return cached;
  let size: [number, number] | null = null;
  const cdn = src.match(
    /^https:\/\/[a-z]+\.cdn\.huanxiang\.io\/eva\/v1\/(?:480|1600)\/(img-[0-9a-f]{32})\.webp$/,
  );
  if (cdn) {
    size = CDN_SIZES[cdn[1]] ?? null;
    imageSizeCache.set(src, size);
    return size;
  }
  // Original EVA INFO images kept on the source host.
  if (src === 'https://www.eva-info.jp/cab/wp-content/uploads/2013/02/mainpict_20140219_a01.jpg' ||
      src === 'https://www.eva-info.jp/cab/wp-content/uploads/2013/01/mainpict_20130118_a01.jpg') {
    return [652, 357];
  }
  try {
    const fd = fs.openSync(path.join(process.cwd(), 'public', src), 'r');
    const buf = Buffer.alloc(65536);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const b = buf.subarray(0, n);
    if (
      b.length > 30 &&
      b.toString('ascii', 0, 4) === 'RIFF' &&
      b.toString('ascii', 8, 12) === 'WEBP'
    ) {
      const kind = b.toString('ascii', 12, 16);
      if (kind === 'VP8X')
        size = [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
      else if (kind === 'VP8L') {
        const v = b.readUInt32LE(21);
        size = [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1];
      } else if (kind === 'VP8 ') {
        size = [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      }
    } else if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) {
          i++;
          continue;
        }
        const marker = b[i + 1];
        if (
          marker >= 0xc0 &&
          marker <= 0xcf &&
          marker !== 0xc4 &&
          marker !== 0xc8 &&
          marker !== 0xcc
        ) {
          size = [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
          break;
        }
        i += 2 + b.readUInt16BE(i + 2);
      }
    } else if (
      b.length > 24 &&
      b.toString('ascii', 1, 4) === 'PNG' &&
      b.toString('ascii', 12, 16) === 'IHDR'
    ) {
      size = [b.readUInt32BE(16), b.readUInt32BE(20)];
    }
  } catch {
    /* missing file: no size attributes, layout still works */
  }
  imageSizeCache.set(src, size);
  return size;
}
