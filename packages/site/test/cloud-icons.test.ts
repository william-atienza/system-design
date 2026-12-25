// The provider icons (ADR-018, P1-330): each file is the recorded one, each row of the data file names
// a recorded icon, and the page adds a symbol only for the icons of its scene.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { checkCloudIcon, logoSrc, withLogos } from '../src/lib/cloud-icons.ts';
import record from '../src/cloud-icons/icons.json' with { type: 'json' };

const here = (path: string) => new URL(path, import.meta.url);
const files = readdirSync(here('../public/cloud-icons/')).sort();

void test('the folder has the recorded files only, each with its digest', () => {
  assert.deepEqual(files, record.icons.map((i) => `${i.name}.png`).sort());
  for (const file of files)
    assert.deepEqual(
      checkCloudIcon(`cloud-icons/${file}`, readFileSync(here(`../public/cloud-icons/${file}`))),
      [],
      file,
    );
});

void test('a changed or unknown icon fails', () => {
  const bytes = readFileSync(here('../public/cloud-icons/aws-aurora.png'));
  const changed = Buffer.concat([bytes, Buffer.from([0])]);
  assert.equal(checkCloudIcon('cloud-icons/aws-aurora.png', changed).length, 1);
  assert.equal(checkCloudIcon('cloud-icons/aws-other.png', bytes).length, 1);
  assert.equal(checkCloudIcon('cloud-icons/x/aws-aurora.png', bytes).length, 1);
  assert.throws(() => logoSrc('aws-other', '/'), /has no icon "aws-other"/);
});

void test('each icon has a pack with a source, a digest and terms', () => {
  for (const icon of record.icons) {
    const pack = record.packs[icon.pack as keyof typeof record.packs];
    assert.match(pack.url, /^https:\/\/.*\.zip$/, icon.name);
    assert.match(pack.sha256, /^[0-9a-f]{64}$/);
    assert.match(pack.terms, /^https:\/\//);
    assert.ok(pack.permission.length > 0);
  }
});

void test('each service of lessons/clouds.toml has a recorded icon, and no icon is without a service', () => {
  const rows = readFileSync(here('../../../lessons/clouds.toml'), 'utf8')
    .split('[[services]]')
    .slice(1);
  const used = new Set<string>();
  for (const row of rows) {
    const icon = /^icon = "([^"]+)"$/m.exec(row)?.[1];
    // Google Cloud has no icons until Google gives its permission (ADR-018).
    const none = /^(own_code = true|cloud = "gcp")$/m.test(row);
    assert.equal(icon === undefined, none, row);
    if (icon !== undefined) used.add(icon);
    const nearest = /^nearest = .*icon = "([^"]+)"/m.exec(row)?.[1];
    if (nearest !== undefined) used.add(nearest);
    assert.ok(!nearest?.startsWith('gcp-'), row);
  }
  assert.deepEqual([...used].sort(), record.icons.map((i) => i.name).sort());
});

void test('a page gets one symbol for each icon of its scene, on the base path of the site', () => {
  const sprite = JSON.stringify({
    root: { viewBox: '0 0 24 24' },
    symbols: [['actor-x', 'X', []]],
  });
  const page = (...logos: (string | undefined)[]) =>
    JSON.stringify({ scene: { actors: logos.map((logo) => ({ id: 'a', logo })) } });
  assert.equal(withLogos(sprite, page(undefined), '/'), sprite, 'General has the sprite as it was');
  const { symbols } = JSON.parse(
    withLogos(sprite, page('aws-aurora', undefined, 'aws-aurora', 'azure-cosmos-db'), '/base/'),
  ) as { symbols: unknown[] };
  assert.deepEqual(symbols.slice(1), [
    [
      'logo-aws-aurora',
      '',
      [['image', { href: '/base/cloud-icons/aws-aurora.png', width: '24', height: '24' }]],
    ],
    [
      'logo-azure-cosmos-db',
      '',
      [
        [
          'image',
          {
            href: '/base/cloud-icons/azure-cosmos-db.png',
            x: '2',
            y: '2',
            width: '20',
            height: '20',
          },
        ],
      ],
    ],
  ]);
});
