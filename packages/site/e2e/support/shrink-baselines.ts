// The last step of tools/visual/renew.sh: delete each image that is not in the list, make the
// images smaller without loss, and print their number and size.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { shrink } from './png.ts';
import { BASELINES, baselineFiles } from './visual.ts';

const names = new Set(baselineFiles());
let total = 0;
let count = 0;
for (const name of readdirSync(BASELINES).sort()) {
  const path = join(BASELINES, name);
  if (!names.has(name)) {
    rmSync(path);
    console.log(`deleted ${name}: it is not in the list`);
    continue;
  }
  const before = readFileSync(path);
  const after = shrink(before);
  if (after.length < before.length) writeFileSync(path, after);
  total += after.length;
  count += 1;
}
console.log(`${String(count)} images, ${(total / 1_000_000).toFixed(1)} MB`);
