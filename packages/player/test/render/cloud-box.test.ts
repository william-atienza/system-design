// A box of the cloud view (ADR-017, P1-305; CLD-5 to CLD-11): the service on line 1 and the job on line 2,
// at the fixed baselines, inside the box at each scale, and no change to a box with no job.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { attr, codePoints, walk, type VNode } from '../../src/render/svg/vtree.ts';
import { buildTimeline } from '../../src/scheduler/timeline.ts';
import type { Lesson } from '../../src/types/index.ts';
import { faulted, frameAt } from './cases.ts';

const run = faulted();

interface Box {
  /** The name texts: line 1, and the job when there is one. */
  readonly names: readonly VNode[];
  /** The count of hidden rows. */
  readonly hidden: VNode | undefined;
  readonly label: string;
  readonly tile: VNode | undefined;
  /** The icon in the tile. */
  readonly icons: readonly VNode[];
}

/** The box of `id` in the last frame of a run, with the fields of its actor changed. */
function box(id: string, change: object, scale = 1): Box {
  const lesson = {
    ...run.lesson,
    scene: {
      ...run.lesson.scene,
      actors: run.lesson.scene.actors.map((a) => (a.id === id ? { ...a, ...change } : a)),
    },
  } as Lesson;
  const timeline = buildTimeline({ trace: run.trace, lesson });
  const names: VNode[] = [];
  const icons: VNode[] = [];
  let tile: VNode | undefined;
  let hidden: VNode | undefined;
  let label = '';
  walk(sceneTree(frameAt(timeline, timeline.steps.length), { scale }), (node) => {
    if (attr(node, 'data-id') !== `node:${id}`) return;
    label = attr(node, 'aria-label') ?? '';
    walk(node, (n) => {
      const c = attr(n, 'class') ?? '';
      if (c.startsWith('ls-node__name')) names.push(n);
      if (c === 'ls-node__hidden') hidden = n;
      if (c.startsWith('ls-node__tile')) tile ??= n;
      if (/#ls-(actor|logo)-/.test(attr(n, 'href') ?? '')) icons.push(n);
    });
  });
  return { names, hidden, label, tile, icons };
}

const texts = (b: Box) => b.names.map((n) => n.text);
const ys = (b: Box) => b.names.map((n) => Number(attr(n, 'y')));

void test('a job is the second line, on the baselines of CLD-7', () => {
  const cloud = { name: 'Aurora PostgreSQL', job: 'Wallets' };
  const full = box('wallets', cloud);
  assert.deepEqual(texts(full), ['Aurora PostgreSQL', 'Wallets']);
  assert.deepEqual(ys(full), [28, 45]);
  assert.equal(attr(full.names[0] as VNode, 'class'), 'ls-node__name');
  assert.equal(attr(full.names[1] as VNode, 'class'), 'ls-node__name ls-node__name--compact');
  const small = box('wallets', cloud, 0.72);
  assert.deepEqual(ys(small).map(Math.round), [22, 36]);
  assert.equal(attr(small.names[0] as VNode, 'x'), attr(small.names[1] as VNode, 'x'));
});

void test('a service shows the icon of the provider in its tile, lit or not (CLD-25, CLD-26)', () => {
  const cloud = { name: 'Aurora PostgreSQL', job: 'Wallets', logo: 'aws-aurora' };
  for (const [id, size, y] of [
    ['wallets', 24, 20],
    ['api', 30, 17],
  ] as const) {
    const { tile, icons } = box(id, cloud);
    assert.equal(attr(tile as VNode, 'class'), 'ls-node__tile ls-node__tile--logo');
    assert.equal(icons.length, 1, 'the neutral icon is not there');
    const icon = icons[0] as VNode;
    assert.equal(attr(icon, 'href'), '#ls-logo-aws-aurora');
    assert.equal(attr(icon, 'aria-hidden'), 'true');
    assert.equal(attr(icon, 'class'), undefined, 'no class can change its colour');
    assert.deepEqual(
      ['x', 'y', 'width', 'height'].map((n) => Number(attr(icon, n))),
      [8, y, size, size],
    );
  }
  const own = box('wallets', { job: 'Your code' });
  assert.equal(attr(own.tile as VNode, 'class'), 'ls-node__tile');
  assert.match(attr(own.icons[0] as VNode, 'href') ?? '', /^#ls-actor-/);
});

void test('your code shows the nearest service at the end of line 2 (CLD-29)', () => {
  const job = 'Your code + Traffic Manager';
  const own = box('wallets', { job, nearest: 'azure-traffic-manager' }, 0.72);
  assert.deepEqual(texts(own)[1], job, 'the job is not cut');
  const [neutral, nearest] = own.icons as [VNode, VNode];
  assert.match(attr(neutral, 'href') ?? '', /^#ls-actor-/, 'the tile keeps the neutral icon');
  assert.equal(attr(nearest, 'href'), '#ls-logo-azure-traffic-manager');
  const line = own.names[1] as VNode;
  const end = Number(attr(line, 'x')) + Number(attr(line, 'textLength') ?? job.length * 7.9);
  assert.ok(end <= Number(attr(nearest, 'x')) - 3.9, 'the text ends before the icon');
  assert.equal(Number(attr(nearest, 'x')) + 16, 352 * 0.72 - 8);
});

void test('a box with no job has one line, at the place that it had', () => {
  assert.deepEqual(ys(box('wallets', {})), [37]);
  assert.deepEqual(ys(box('api', {}, 0.72)).map(Math.round), [27]);
});

void test('the accessible name has the job in place of the icon word (CLD-11)', () => {
  const { label } = box('api', { name: 'API Gateway', job: 'Payments API' });
  assert.match(label, /^API Gateway, Payments API, [A-Z][a-z ]+ zone/);
  // A job that no service does keeps its name, and "Your code" is always said.
  const own = box('wallets', { name: 'Database', icon: 'database', job: 'Your code' });
  assert.match(own.label, /^Database, Your code, /);
});

void test('a job of 20 characters stays inside its box, with text spacing also (CLD-6)', () => {
  const job = 'Core banking service';
  assert.equal(codePoints(job).length, 20);
  for (const id of ['api', 'wallets'])
    for (const scale of [0.72, 0.86, 1]) {
      const line = box(id, { job }, scale).names[1] as VNode;
      const width = (id === 'api' ? 272 : 352) * scale;
      const end = Number(attr(line, 'x')) + Number(attr(line, 'textLength') ?? 20 * 7.9);
      assert.ok(
        end <= width - 7.9,
        `${id} at ${String(scale)}: ${String(end)} of ${String(width)}`,
      );
    }
});
