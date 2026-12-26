// The cloud views (ADR-017, P1-306): the closed list, the addresses, the checks of a compiled cloud file
// and the stored selection of the home page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cardServices, checkCloud, CLOUDS, hasClouds, VIEW_NAMES } from '../src/lib/cloud.ts';
import { checkLesson } from '../src/lib/lessons.ts';
import { cataloguePath, lessonPath } from '../src/lib/paths.ts';

const proof = { source: 'https://docs.aws.amazon.com/x', checked: '2026-12-24' };
const option = { official: 'X', pro: 'A pro.', con: 'A con.', when: 'Select it now.', ...proof };
const view = {
  id: 'aws',
  state: 'named',
  services: ['API Gateway'],
  jobs: [{ names: ['API gateway'], cells: { aws: { official: 'Amazon API Gateway', ...proof } } }],
  behaviours: [
    {
      name: 'A quota',
      cells: { aws: { claim: 'differs', sentence: 'API Gateway: it differs.', ...proof } },
    },
  ],
  notes: [{ cloud: 'gcp', text: 'A note.', ...proof }],
  options: [{ names: ['API gateway'], rows: [option, { ...option, official: 'Y' }] }],
};

void test('the control has General and the three clouds, in this order', () => {
  assert.deepEqual(
    VIEW_NAMES.map((v) => v.cloud),
    [undefined, 'aws', 'azure', 'gcp'],
  );
  assert.deepEqual([...CLOUDS], ['aws', 'azure', 'gcp']);
});

void test('a General address does not change, and a cloud is the last part of its address', () => {
  assert.equal(cataloguePath('/', 'en'), '/en/');
  assert.equal(cataloguePath('/x/', 'en', 'gcp'), '/x/en/cloud/gcp/');
  assert.equal(lessonPath('/', 'en', 'a1-b'), '/en/lessons/a1-b/');
  assert.equal(lessonPath('/', 'en', 'a1-b', 'aws'), '/en/lessons/a1-b/aws/');
});

void test('a card shows three services at most', () => {
  assert.deepEqual(cardServices(['a', 'b', 'c']), { shown: ['a', 'b', 'c'], more: 0 });
  assert.deepEqual(cardServices(['a', 'b', 'c', 'd', 'e']), { shown: ['a', 'b', 'c'], more: 2 });
});

void test('a cloud file is checked, and bad data fails with its location', () => {
  assert.equal(checkCloud(view, 'aws', 'c').state, 'named');
  const bad = (change: object, where: RegExp): void => {
    assert.throws(() => checkCloud({ ...view, ...change }, 'aws', 'c'), where);
  };
  bad({ id: 'gcp' }, /c\.id/);
  bad({ state: 'maybe' }, /c\.state/);
  const job = (cell: object) => ({ jobs: [{ names: ['x'], cells: { aws: cell } }] });
  bad(job({ official: 'X', ...proof, source: 'http://a.b/' }), /cells\.aws\.source/);
  bad(job({ official: 'X', ...proof, source: 'javascript:alert(1)' }), /cells\.aws\.source/);
  bad(job({ official: 'X', ...proof, checked: 'today' }), /cells\.aws\.checked/);
  bad(job({ ...proof }), /cells\.aws\.official/);
  bad({ jobs: [{ names: ['x'], cells: { oracle: proof } }] }, /cells\.oracle/);
  bad(
    { behaviours: [{ name: 'x', cells: { aws: { claim: 'absent', ...proof } } }] },
    /cells\.aws\.sentence/,
  );
  bad({ notes: [{ cloud: 'gcp', text: '', ...proof }] }, /notes\[0\]\.text/);
  const options = (...rows: object[]) => ({ options: [{ names: [], rows }] });
  bad(options(option), /options\[0\]\.rows/);
  bad(options(option, { ...option, con: '' }), /rows\[1\]\.con/);
  bad(options(option, { ...option, source: 'javascript:alert(1)' }), /rows\[1\]\.source/);
});

void test('a lesson has a cloud only when it is read as one', () => {
  const toy = JSON.parse(
    readFileSync(new URL('../fixtures/lessons/toy/lesson.json', import.meta.url), 'utf8'),
  ) as object;
  assert.equal('cloud' in checkLesson({ ...toy, cloud: view }, 't'), false);
  assert.equal(checkLesson({ ...toy, cloud: view }, 't', 'aws').cloud?.id, 'aws');
  assert.throws(() => checkLesson(toy, 't', 'aws'), /t\.cloud/);
});

void test('a build has cloud pages only when each lesson has cloud files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clouds-'));
  for (const id of ['a1', 'b1']) mkdirSync(join(dir, id));
  writeFileSync(join(dir, 'a1', 'aws.json'), '{}');
  assert.equal(hasClouds(dir, ['a1', 'b1']), false);
  assert.equal(hasClouds(dir, ['a1']), true);
  assert.equal(hasClouds(dir, []), false);
});

/** Runs cloud-home.ts on a page of the view `current`, with `stored` in the storage. */
async function home(current: string, stored: string | null | Error, hash = '') {
  const kept: string[] = [];
  const gone: string[] = [];
  const clicks: (() => void)[] = [];
  const links = ['general', 'aws', 'azure', 'gcp'].map((cloud) => ({
    dataset: { cloud },
    href: `/en/cloud/${cloud}/`,
    hash: '#lessons',
    hasAttribute: () => cloud === current,
    addEventListener: (_: string, fn: () => void) => clicks.push(fn),
  }));
  const g = globalThis as Record<string, unknown>;
  const names = ['document', 'location', 'localStorage'];
  const saved = names.map((n) => Object.getOwnPropertyDescriptor(g, n));
  const set = (name: string, value: unknown): void => {
    Object.defineProperty(g, name, { value, configurable: true, writable: true });
  };
  set('document', { querySelectorAll: () => links });
  set('location', { hash, replace: (to: string) => gone.push(to) });
  set('localStorage', {
    getItem: () => {
      if (stored instanceof Error) throw stored;
      return stored;
    },
    setItem: (key: string, value: string) => {
      if (stored instanceof Error) throw stored;
      kept.push(`${key}=${value}`);
    },
  });
  try {
    await import(`../src/player/cloud-home.ts?case=${current}-${String(stored)}-${hash}`);
    clicks[2]?.();
  } finally {
    names.forEach((n, i) => {
      const was = saved[i];
      if (was) Object.defineProperty(g, n, was);
      else Reflect.deleteProperty(g, n);
    });
  }
  return { kept, gone, links };
}

void test('the General home page opens the stored cloud, and no other value or page moves', async () => {
  assert.deepEqual((await home('general', 'gcp')).gone, ['/en/cloud/gcp/']);
  for (const stored of [null, 'general', '', 'oracle', '//evil.example/', '__proto__'])
    assert.deepEqual((await home('general', stored)).gone, [], String(stored));
  assert.deepEqual((await home('aws', 'gcp')).gone, []);
  // The place on the page stays: the link has #lessons only when the address had it.
  assert.equal((await home('general', 'aws', '')).links[1]?.hash, '');
  assert.equal((await home('general', 'aws', '#lessons')).links[1]?.hash, '#lessons');
});

void test('the lesson page stores the selection under the same key, and never reads it', () => {
  const read = (file: string) =>
    readFileSync(new URL(`../src/player/${file}.ts`, import.meta.url), 'utf8');
  assert.match(read('cloud-home'), /getItem\('sda-cloud'\)/);
  assert.match(read('reading-list'), /setItem\('sda-cloud', a\.dataset\['cloud'\]/);
  assert.doesNotMatch(read('reading-list'), /getItem/);
});

void test('a click stores one of the four words, and blocked storage changes nothing', async () => {
  assert.deepEqual((await home('general', null, '#a')).kept, ['sda-cloud=azure']);
  const blocked = await home('general', new Error('blocked'));
  assert.deepEqual([blocked.gone, blocked.kept], [[], []]);
});
