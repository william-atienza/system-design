#!/usr/bin/env node
// TypeScript types from the lesson schema (P0-18, ADR-003 rule 5) and the guide schema (P0-70).
// `pnpm lesson:types` emits each JSON Schema from crates/lesson-schema and writes
// packages/player/src/generated/{lesson-v1,guide-v1}.ts, which are git-ignored (AGENTS.md). The
// root typecheck, lint and test scripts run it first. `--check` reports whether the files are
// current.
//
// It reads the subset of JSON Schema that schema.rs emits: $ref, enum, strings, integers,
// booleans, arrays, objects with fixed properties, string-keyed maps, the `value` if/then/else
// chain, an `anyOf` of objects told apart by `kind` (the prose nodes of a compiled guide), and
// the validation-only `allOf` on the document types (types cannot state which parts a kind
// requires or when verified_on is needed, so those stay optional here and validate() decides).
// Anything else is an error, so a schema change the generator does not understand cannot
// silently produce a looser type.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as prettier from 'prettier';
import { guideSchema, lessonSchema, root } from './emit.mjs';

// The schema being generated. Set by generate(); the helpers below read it.
let defs = {};
let allOfOn = [];

// Names that would collide with the player's own types or DOM globals get another name.
const RENAME = { money: 'WireMoney', value: 'ParamValue', date: 'IsoDate' };
const pascal = (s) => RENAME[s] ?? s.replace(/^[a-z]/, (c) => c.toUpperCase());
// Money amounts use the player's own brand (packages/player/src/money.ts), not a new type.
const IMPORTED = { minorUnits: 'MinorUnits' };
const refName = (ref) => {
  const m = /^#\/\$defs\/([A-Za-z]+)$/.exec(ref);
  if (!m || !(m[1] in defs)) throw new Error(`unsupported $ref ${ref}`);
  return IMPORTED[m[1]] ?? pascal(m[1]);
};
const lit = (v) => JSON.stringify(v);
const doc = (text, indent = '') =>
  text ? `${indent}/** ${text.replace(/\*\//g, '*\\/')} */\n` : '';
// Keywords that only narrow values a type already allows.
const VALIDATION = new Set([
  'description',
  'pattern',
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'multipleOf',
  'minItems',
  'maxItems',
  'uniqueItems',
  'maxProperties',
  'propertyNames',
  'required',
  'additionalProperties',
]);

function known(s, path, extra = []) {
  for (const k of Object.keys(s))
    if (!VALIDATION.has(k) && !extra.includes(k))
      throw new Error(`${path}: unsupported keyword ${k}`);
}

function ts(s, path) {
  if (s.$ref) {
    known(s, path, ['$ref']);
    return refName(s.$ref);
  }
  if (s.enum) {
    known(s, path, ['enum']);
    return s.enum.map(lit).join(' | ');
  }
  if (s.anyOf) {
    known(s, path, ['anyOf']);
    return s.anyOf.map((v, i) => ts(v, `${path}|${i}`)).join(' | ');
  }
  if (s.if) {
    // `value`: an if/then/else chain keyed on type and required properties.
    const out = [];
    let node = s;
    while (node?.if) {
      out.push(ts(node.then, `${path}.then`));
      node = node.else;
    }
    if (node) out.push(ts(node, `${path}.else`));
    for (const t of [].concat(s.type ?? []))
      if (t === 'boolean') out.push('boolean');
      else if (t !== 'string' && t !== 'object')
        throw new Error(`${path}: type ${t} has no branch`);
    return out.join(' | ');
  }
  switch (s.type) {
    case 'string':
      known(s, path, ['type']);
      return 'string';
    case 'integer':
      known(s, path, ['type']);
      return 'number';
    case 'boolean':
      known(s, path, ['type']);
      return 'boolean';
    case 'array':
      known(s, path, ['type', 'items']);
      return `readonly ${ts(s.items, `${path}[]`).includes(' ') ? `(${ts(s.items, `${path}[]`)})` : ts(s.items, `${path}[]`)}[]`;
    case 'object':
      if (s.properties) return objectType(s, path);
      if (typeof s.additionalProperties === 'object') {
        known(s, path, ['type']);
        return `Readonly<Record<string, ${ts(s.additionalProperties, `${path}{}`)}>>`;
      }
      break;
    default:
      break;
  }
  throw new Error(`${path}: unsupported schema ${JSON.stringify(s).slice(0, 80)}`);
}

function objectType(s, path) {
  known(s, path, ['type', 'properties', ...(allOfOn.includes(path) ? ['allOf'] : [])]);
  if (s.additionalProperties !== false)
    throw new Error(`${path}: objects with fixed properties must set additionalProperties: false`);
  const req = new Set(s.required ?? []);
  const entries = Object.entries(s.properties);
  if (entries.length === 0) return 'Readonly<Record<string, never>>';
  const lines = entries.map(
    ([k, v]) =>
      `${doc(v.description, '  ')}  readonly ${/^[a-z_]+$/.test(k) ? k : lit(k)}${req.has(k) ? '' : '?'}: ${ts(v, `${path}.${k}`)};`,
  );
  return `{\n${lines.join('\n')}\n}`;
}

const TARGETS = [
  {
    outFile: 'packages/player/src/generated/lesson-v1.ts',
    schema: lessonSchema,
    idConst: 'LESSON_SCHEMA_ID',
    allOfOn: ['lesson', 'lessonJson'],
    consts: {
      partName: 'PART_NAMES',
      cardType: 'CARD_TYPES',
      faultKind: 'FAULT_KINDS',
      icon: 'ICONS',
      lessonKind: 'LESSON_KINDS',
      reviewState: 'REVIEW_STATES',
      stage: 'STAGES',
      appScreen: 'APP_SCREENS',
      lensKind: 'LENS_KINDS',
      cloud: 'CLOUDS',
      cloudState: 'CLOUD_STATES',
      claimKind: 'CLAIM_KINDS',
    },
  },
  {
    // The guide file stands alone: it repeats the few shared types (money, value, slug) so a
    // guide page does not load the lesson types.
    outFile: 'packages/player/src/generated/guide-v1.ts',
    schema: guideSchema,
    idConst: 'GUIDE_SCHEMA_ID',
    allOfOn: ['guide', 'guideJson'],
    consts: { guidePart: 'GUIDE_PARTS', guideSet: 'GUIDE_SETS' },
  },
];

function generate(target) {
  const schema = target.schema();
  defs = schema.$defs;
  allOfOn = target.allOfOn;
  const parts = [
    '// Generated by tools/lesson-schema/gen-types.mjs from the JSON Schema that',
    '// crates/lesson-schema emits. Do not edit by hand: change the Rust types and run',
    '// `pnpm lesson:types`.',
    '',
    "import type { MinorUnits } from '../money.ts';",
    '',
    `/** ${schema.title}: the schema version this file describes. */`,
    `export const ${target.idConst} = ${lit(schema.$id)};`,
    '',
  ];
  for (const [name, c] of Object.entries(target.consts)) {
    parts.push(`/** Every \`${name}\` value, in schema order. */`);
    parts.push(`export const ${c} = ${JSON.stringify(defs[name].enum)} as const;`, '');
  }
  for (const [name, def] of Object.entries(defs)) {
    if (name in IMPORTED) continue;
    const T = pascal(name);
    const isInterface =
      def.type === 'object' && def.properties && Object.keys(def.properties).length > 0;
    const body = isInterface ? objectType(def, name) : ts(def, name);
    parts.push(
      isInterface
        ? `${doc(def.description)}export interface ${T} ${body}`
        : `${doc(def.description)}export type ${T} = ${body};`,
      '',
    );
  }
  return parts.join('\n');
}

for (const target of TARGETS) {
  const { outFile } = target;
  const config = (await prettier.resolveConfig(join(root, outFile))) ?? {};
  const text = await prettier.format(generate(target), {
    ...config,
    filepath: join(root, outFile),
  });
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(join(root, outFile), 'utf8');
    } catch {
      // missing file: reported below
    }
    if (current !== text) {
      console.log(
        `FAIL ${outFile} is out of date with crates/lesson-schema; run pnpm lesson:types`,
      );
      process.exitCode = 1;
    } else console.log(`ok   ${outFile} matches crates/lesson-schema`);
  } else {
    mkdirSync(dirname(join(root, outFile)), { recursive: true });
    writeFileSync(join(root, outFile), text);
    console.log(`wrote ${outFile}`);
  }
}
