// The cloud views (ADR-017, P1-306): General, AWS, Azure and Google Cloud. Each view is a static
// page. `sdc build` writes `<cloud>.json` beside `lesson.json` when the repository has
// lessons/clouds.toml. This module holds the closed list of clouds and reads the part `cloud` of such a
// file. A build with no cloud files, such as a fixture site, has no cloud page and no control.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  CLAIM_KINDS,
  CLOUD_STATES,
  CLOUDS,
  type Cloud,
  type CloudView,
} from '../../../player/src/generated/lesson-v1.ts';
import type { StringKey } from '../i18n/index.ts';

export { CLOUDS, type Cloud, type CloudView };

/** The name of each view, in the order of the control (CLD-1). */
export const VIEW_NAMES: readonly { readonly cloud?: Cloud; readonly name: StringKey }[] = [
  { name: 'cloud.general' },
  { cloud: 'aws', name: 'cloud.aws' },
  { cloud: 'azure', name: 'cloud.azure' },
  { cloud: 'gcp', name: 'cloud.gcp' },
];

export const CLOUD_NAMES: Readonly<Record<Cloud, StringKey>> = {
  aws: 'cloud.aws',
  azure: 'cloud.azure',
  gcp: 'cloud.gcp',
};

/** The most service names on a home card (CLD-21). */
export const CARD_SERVICES_MAX = 3;

/** The labels of a card, and how many more the lesson has. */
export function cardServices(services: readonly string[]): {
  readonly shown: readonly string[];
  readonly more: number;
} {
  return {
    shown: services.slice(0, CARD_SERVICES_MAX),
    more: Math.max(0, services.length - CARD_SERVICES_MAX),
  };
}

/** Whether the build has cloud files. `sdc build` writes them for each lesson or for none. */
export function hasClouds(lessonsDir: string, ids: readonly string[]): boolean {
  return ids.length > 0 && ids.every((id) => existsSync(join(lessonsDir, id, 'aws.json')));
}

type Json = Readonly<Record<string, unknown>>;

function check(ok: boolean, where: string, what: string): asserts ok {
  if (!ok) throw new Error(`${where}: ${what}`);
}

function object(value: unknown, where: string): Json {
  check(typeof value === 'object' && value !== null && !Array.isArray(value), where, 'no object');
  return value as Json;
}

function list(value: unknown, where: string): readonly unknown[] {
  check(Array.isArray(value), where, 'not an array');
  return value as readonly unknown[];
}

function words(value: unknown, where: string): void {
  check(typeof value === 'string' && value.trim() !== '', where, 'not a non-empty string');
}

/** A source is an https URL, and a check date is YYYY-MM-DD. `sdc check` has the list of hosts. */
function proof(row: Json, where: string): void {
  const { source, checked } = row;
  check(
    typeof source === 'string' && URL.canParse(source) && new URL(source).protocol === 'https:',
    `${where}.source`,
    'not an https URL',
  );
  check(
    typeof checked === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(checked),
    `${where}.checked`,
    'not a date',
  );
}

/** Checks the part `cloud` of a compiled lesson: the texts and the links that a page shows. */
export function checkCloud(value: unknown, cloud: Cloud, where: string): CloudView {
  const view = object(value, where);
  check(view.id === cloud, `${where}.id`, `not ${cloud}`);
  check(
    (CLOUD_STATES as readonly unknown[]).includes(view.state),
    `${where}.state`,
    'not a known state',
  );
  list(view.services, `${where}.services`).forEach((s, i) => {
    words(s, `${where}.services[${String(i)}]`);
  });
  const cells = (row: Json, at: string, read: (cell: Json, at: string) => void): void => {
    for (const [id, cell] of Object.entries(object(row.cells, `${at}.cells`))) {
      const w = `${at}.cells.${id}`;
      check((CLOUDS as readonly string[]).includes(id), w, 'not a cloud');
      const c = object(cell, w);
      proof(c, w);
      if (c.setting !== undefined) words(c.setting, `${w}.setting`);
      read(c, w);
    }
  };
  list(view.jobs, `${where}.jobs`).forEach((job, i) => {
    const at = `${where}.jobs[${String(i)}]`;
    const row = object(job, at);
    check(list(row.names, `${at}.names`).length > 0, `${at}.names`, 'empty');
    cells(row, at, (c, w) => {
      if (c.own_code !== true) words(c.official, `${w}.official`);
    });
  });
  list(view.behaviours, `${where}.behaviours`).forEach((behaviour, i) => {
    const at = `${where}.behaviours[${String(i)}]`;
    const row = object(behaviour, at);
    words(row.name, `${at}.name`);
    cells(row, at, (c, w) => {
      check(
        (CLAIM_KINDS as readonly unknown[]).includes(c.claim),
        `${w}.claim`,
        'not a known claim',
      );
      if (c.claim !== 'same') words(c.sentence, `${w}.sentence`);
    });
  });
  list(view.notes, `${where}.notes`).forEach((note, i) => {
    const at = `${where}.notes[${String(i)}]`;
    const row = object(note, at);
    check((CLOUDS as readonly unknown[]).includes(row.cloud), `${at}.cloud`, 'not a cloud');
    words(row.text, `${at}.text`);
    proof(row, at);
  });
  list(view.options, `${where}.options`).forEach((group, i) => {
    const at = `${where}.options[${String(i)}]`;
    const { names, rows } = object(group, at);
    list(names, `${at}.names`).forEach((name, n) => {
      words(name, `${at}.names[${String(n)}]`);
    });
    const { length } = list(rows, `${at}.rows`);
    check(length === 2 || length === 3, `${at}.rows`, 'not a choice of 2 or 3');
    list(rows, `${at}.rows`).forEach((option, n) => {
      const w = `${at}.rows[${String(n)}]`;
      const row = object(option, w);
      for (const field of ['official', 'pro', 'con', 'when']) words(row[field], `${w}.${field}`);
      proof(row, w);
    });
  });
  return view as unknown as CloudView;
}
