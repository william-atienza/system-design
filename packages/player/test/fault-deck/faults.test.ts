// The fault deck's model (P1-23 slice 2): only the faults the lesson declares are listed, the
// authored run has them all on, and one toggle changes one fault and keeps declaration order.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { afterToggle, declaredFaults, faultsOn } from '../../src/fault-deck/faults.ts';
import { actionForKey } from '../../src/transport/keymap.ts';
import { mountTransport } from '../../src/transport/transport.ts';
import { PlayerSettings } from '../../src/settings.ts';
import { Player } from '../../src/player/player.ts';
import type { CompiledLesson } from '../../src/types/index.ts';
import { FakeTimeline, RecordingRenderer, example, lesson as sample } from '../helpers.ts';
import { createWaapiDriver } from '../../src/anim/waapi-driver.ts';
import { UiDocument, html, htmlDoc } from '../ui-fake.ts';

const site = new URL('../../../site/fixtures/', import.meta.url);
const toy = JSON.parse(
  readFileSync(new URL('lessons/toy/lesson.json', site), 'utf8'),
) as CompiledLesson;

void test('lists only the faults the scenario declares', () => {
  assert.deepEqual(declaredFaults(toy, 'naive-reply-lost'), [
    { id: 'lose-reply', kind: 'drop', target: 'service-to-client' },
  ]);
  assert.deepEqual(declaredFaults(toy, 'happy-path'), []);
  assert.deepEqual(declaredFaults(toy, 'no-such-scenario'), []);
});

void test('the authored run has every declared fault on; the fragment says which are on', () => {
  assert.deepEqual(faultsOn(toy, 'naive-reply-lost', {}), ['lose-reply']);
  assert.deepEqual(
    faultsOn(toy, 'naive-reply-lost', { scenario: 'naive-reply-lost', faults: [] }),
    [],
  );
  // A fragment about another scenario leaves this one authored.
  assert.deepEqual(
    faultsOn(toy, 'naive-reply-lost', { scenario: 'fixed-reply-lost', faults: [] }),
    ['lose-reply'],
  );
  // An id the scenario does not declare is never listed as on.
  assert.deepEqual(
    faultsOn(toy, 'naive-reply-lost', { scenario: 'naive-reply-lost', faults: ['evil'] }),
    [],
  );
});

void test('a toggle changes one fault', () => {
  assert.deepEqual(afterToggle(toy, 'naive-reply-lost', {}, 'lose-reply', false), []);
  assert.deepEqual(
    afterToggle(
      toy,
      'naive-reply-lost',
      { scenario: 'naive-reply-lost', faults: [] },
      'lose-reply',
      true,
    ),
    ['lose-reply'],
  );
});

void test('F reaches the page only through the transport, and only when a handler is set', () => {
  assert.deepEqual(actionForKey({ key: 'F' }), { type: 'reserved', name: 'faults' });
  assert.equal(actionForKey({ key: 'f', ctrlKey: true }), null);
  const doc = new UiDocument();
  const host = doc.createElement('sd-player');
  const clock = new FakeTimeline();
  const player = new Player({
    renderer: new RecordingRenderer(clock),
    driver: createWaapiDriver({ clock: clock.clock }),
  });
  player.load({ trace: example('idempotent-retry.json'), lesson: sample('b1-lesson.json') });
  let opened = 0;
  const without = mountTransport({
    document: htmlDoc(doc),
    host: html(host),
    player,
    settings: new PlayerSettings({ singleKeyShortcuts: true }),
  });
  assert.equal(without.run({ type: 'reserved', name: 'faults' }), false);
  const withDeck = mountTransport({
    document: htmlDoc(doc),
    host: html(host),
    player,
    settings: new PlayerSettings({ singleKeyShortcuts: true }),
    onFaults: () => {
      opened += 1;
      return true;
    },
  });
  assert.equal(withDeck.run({ type: 'reserved', name: 'faults' }), true);
  assert.equal(opened, 1);
  assert.equal(withDeck.run({ type: 'reserved', name: 'compare' }), false);
});
