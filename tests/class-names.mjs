import assert from 'node:assert/strict';
import { compactClasses, compactSelector } from '../lib/class-names.ts';
import { compactClient } from '../scripts/compact-classes.mjs';

export function checkClassNames() {
  assert.equal(compactClasses('card  newscard\tcard-actions'), 'Z  E\tcard-actions');
  assert.throws(() => compactClasses('card E'), /Reserved class/);
  const selector = '[data-i18n="cat.card"] .card:not(.detailcover) .card-actions';
  const expected = '[data-i18n="cat.card"] .Z:not(.U) .card-actions';
  assert.equal(compactSelector(selector), expected);
  assert.equal(compactSelector(expected), expected);

  const source = [
    'const label = "新聞";',
    'const selector = "[data-bg], .newsgallery > figure > span";',
    'const html = `<div class="cardimgs${two ? " two" : ""}">${label}</div>`;',
    'link.className = "offbtn primary";',
    'link.classList.contains("offbtn");',
    'doc.querySelector("h3, h1.detailh1");',
    'doc.querySelector(config.card);',
    'const key = "cat.card", url = "/assets/file.card";',
  ].join('\n');
  assert.equal(compactClient(source, 'fixture.ts'), source
    .replace('.newsgallery', '.T')
    .replace('cardimgs', 'AP')
    .replace('offbtn primary', 'B W')
    .replace('offbtn', 'B')
    .replace('.detailh1', '.Q'));
}
