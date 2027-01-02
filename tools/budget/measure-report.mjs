#!/usr/bin/env node
// Measurement only (P0-41 slice 14, #234), never merged. It reads the measure-arms.json file of each
// machine and prints the report. Usage: node tools/budget/measure-report.mjs <dir>
// The rule is that of today: a median of three plays fails when it is more than 20% over the record.
//  - "record of main": the record in frame-baseline.json (arms a and b only).
//  - "own record": the highest of six machines is the record, and the other six are judged. This is
//    done for each of the 924 ways to take six of 12, so the three arms have the same test. The
//    figure is the mean, for 12 machines.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { median } from './perf-lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { tolerance, rows: records } = JSON.parse(
  readFileSync(join(here, 'frame-baseline.json'), 'utf8'),
);
const dir = process.argv[2];
const machines = readdirSync(dir, { recursive: true })
  .filter((f) => f.endsWith('measure-arms.json'))
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
  .sort((a, b) => a.machine - b.machine);
const count = machines.length;
console.log(`machines: ${machines.map((m) => m.machine).join(', ')} (${count})`);
console.log(
  `planted slow-down of a fixed loop, before and after the plays: ${machines.map((m) => `${m.planted.before.toFixed(3)}/${m.planted.after.toFixed(3)}`).join(', ')}`,
);
if (count !== 12) console.log(`WARNING: ${count} machines, not 12`);

function* subsets(n, k, from = 0, taken = []) {
  if (taken.length === k) yield taken;
  else for (let i = from; i < n; i++) yield* subsets(n, k, i + 1, [...taken, i]);
}
/** The mean number of `judged` over the record of six machines of `normal`, for 12 machines. */
function ownRecord(normal, judged) {
  let over = 0;
  let total = 0;
  for (const six of subsets(count, Math.floor(count / 2))) {
    const ceiling = Math.max(...six.map((i) => normal[i])) * (1 + tolerance);
    judged.forEach((v, i) => {
      if (six.includes(i)) return;
      total += 1;
      if (v > ceiling) over += 1;
    });
  }
  return ((over / total) * 12).toFixed(1);
}
const list = (v) => v.map((x) => x.toFixed(2)).join(', ');

for (const row of Object.keys(machines[0].rows)) {
  const med = (arm) => machines.map((m) => median(m.rows[row][arm]));
  const [a, b, aSlow, bSlow, ref] = ['a', 'b', 'aSlow', 'bSlow', 'ref'].map(med);
  const c = a.map((v, i) => v / ref[i]);
  const cSlow = aSlow.map((v, i) => v / ref[i]);
  const record = records.frameWork1x[row].baseline;
  const over = (v) => v.filter((x) => x > record * (1 + tolerance)).length;
  console.log(`\n## ${row} (record ${record} ms, fails above ${(record * 1.2).toFixed(2)} ms)`);
  for (const [name, v] of Object.entries({ a, b, aSlow, bSlow, ref, c, cSlow }))
    console.log(`${name.padEnd(6)} median ${median(v).toFixed(2)}: ${list(v)}`);
  console.log(
    `planted slow-down in the figures: a ${list(aSlow.map((v, i) => v / a[i]))}\n` +
      `                                  b ${list(bSlow.map((v, i) => v / b[i]))}`,
  );
  console.log(
    '| arm | false alarms, record of main | found, record of main | false alarms, own record | found, own record |',
  );
  console.log('| --- | --- | --- | --- | --- |');
  console.log(`| a | ${over(a)} | ${over(aSlow)} | ${ownRecord(a, a)} | ${ownRecord(a, aSlow)} |`);
  console.log(`| b | ${over(b)} | ${over(bSlow)} | ${ownRecord(b, b)} | ${ownRecord(b, bSlow)} |`);
  console.log(`| c | none | none | ${ownRecord(c, c)} | ${ownRecord(c, cSlow)} |`);
  console.log(
    `arm b: ${b.filter((v) => v > record).length} of ${count} medians are above the record; ` +
      `the median of the machines is ${median(b) > record ? 'ABOVE' : 'not above'} it`,
  );
}
