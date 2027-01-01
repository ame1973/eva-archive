import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { outputTree } from '../scripts/generated-files.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-generated-'));
const current = path.join(root, 'current.json');
const retired = path.join(root, 'retired.json');
try {
  fs.writeFileSync(current, '[]');
  fs.writeFileSync(retired, '[]');
  fs.utimesSync(current, 1000, 1000);
  const output = outputTree(root);
  output.write(current, '[]');
  assert.ok(fs.existsSync(retired));
  output.finish();
  assert.equal(fs.statSync(current).mtimeMs, 1000000);
  assert.ok(!fs.existsSync(retired));
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
