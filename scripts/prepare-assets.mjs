import { mkdir, readFile, writeFile } from 'node:fs/promises';

// Split the generated font declarations without changing the subset generator.
export async function prepareAssets() {
  await mkdir('.generated', { recursive: true });
  const faces = (await readFile('src/styles/fonts.css', 'utf8')).split('\n');
  for (const family of ['abril', 'shippori', 'notoserifsc', 'notoserifkr']) {
    const css = faces.filter((line) => line.includes('/fonts/' + family + '/')).join('\n');
    if (!css) throw new Error('Missing font family: ' + family);
    await writeFile('.generated/' + family + '.css', css);
  }
}
