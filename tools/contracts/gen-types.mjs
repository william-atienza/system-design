#!/usr/bin/env node
// TypeScript types from the trace contract (P0-10, docs/trace-contract.md).
// `pnpm contracts:types` writes packages/player/src/generated/trace-v1.ts, which is git-ignored
// (generated files are never committed, AGENTS.md). The root typecheck, lint and test scripts run
// it first. `--check` reports whether the file on disk is current.
//
// A small generator for the subset of JSON Schema the contract uses: $ref, const, enum, objects
// with fixed properties, string-keyed maps, arrays, and the two if/then discriminators (`event`
// by kind, `value` by shape). Anything else is an error, so a schema change that the generator
// does not understand cannot silently produce a looser type.
//
// Every integer that the schema carries as a string gets a branded type, so a plain string or a
// JS number cannot be passed where one is expected. Rates stay plain decimal strings until a
// rate helper exists (P0-12). Money's `minor` is the player's
// own `MinorUnits` brand (packages/player/src/money.ts).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const schemaFile = 'docs/contracts/trace-v1.schema.json';
const outFile = 'packages/player/src/generated/trace-v1.ts';
const schema = JSON.parse(readFileSync(join(root, schemaFile), 'utf8'));
const defs = schema.$defs;

// Names that would shadow DOM globals (Event, Request, Error) get a prefix.
// `money` becomes WireMoney: the player's own Money (money.ts) narrows the currency, and the
// loader converts with parseMoney, so the two must not be confused.
const RENAME = {
  event: 'TraceEvent',
  request: 'RunRequest',
  error: 'TraceError',
  money: 'WireMoney',
};
const pascal = (s) => RENAME[s] ?? s.replace(/(^|-)([a-z])/g, (_, __, c) => c.toUpperCase());
// Definitions that become branded strings instead of plain aliases.
const BRANDS = {
  intString: 'A signed integer as a canonical decimal string.',
  uintString: 'An unsigned 64-bit integer as a canonical decimal string.',
};
const refName = (ref) => {
  const m = /^#\/\$defs\/([A-Za-z0-9-]+)$/.exec(ref);
  if (!m || !(m[1] in defs)) throw new Error(`unsupported $ref ${ref}`);
  return pascal(m[1]);
};
const lit = (v) => JSON.stringify(v);
const doc = (text, indent = '') =>
  text ? `${indent}/** ${text.replace(/\*\//g, '*\\/')} */\n` : '';

function ts(s, path) {
  if (s === true) return 'unknown';
  if (s.$ref) {
    if (path.endsWith('money.minor')) return 'MinorUnits';
    return refName(s.$ref);
  }
  if ('const' in s) return lit(s.const);
  if (s.enum) return s.enum.map(lit).join(' | ');
  if (s.allOf) {
    // The discriminator's own `properties` (kind enum) only restate what the branches fix.
    // `event`: allOf of if {kind: const} then $ref -> a union of the referenced types.
    return s.allOf
      .map((b, n) => {
        if (!b.if || !b.then?.$ref)
          throw new Error(`${path}.allOf[${n}]: only if/then branches are supported`);
        return refName(b.then.$ref);
      })
      .join(' | ');
  }
  if (s.if) {
    // `value`: an if/then/else chain keyed on type and required properties, plus the listed
    // types that no branch names.
    const out = [];
    const named = new Set();
    let node = s;
    while (node && node.if) {
      out.push(ts(node.then, `${path}.then`));
      if (typeof node.if.type === 'string' && !node.if.required) named.add(node.if.type);
      if (node.if.type === 'object' && !node.if.required) named.add('object');
      node = node.else;
    }
    if (node) out.push(ts(node, `${path}.else`));
    for (const t of [].concat(s.type ?? [])) {
      if (named.has(t) || t === 'object') continue;
      if (t === 'boolean' || t === 'null') out.push(t);
      else throw new Error(`${path}: type ${t} has no branch`);
    }
    return out.join(' | ');
  }
  switch (s.type) {
    case 'string':
      return 'string';
    case 'integer':
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return `readonly (${ts(s.items, `${path}[]`)})[]`;
    case 'object':
      if (s.properties) return objectType(s, path);
      if (s.additionalProperties && typeof s.additionalProperties === 'object')
        return `Readonly<Record<string, ${ts(s.additionalProperties, `${path}{}`)}>>`;
      break;
    default:
      break;
  }
  throw new Error(`${path}: unsupported schema ${JSON.stringify(s).slice(0, 80)}`);
}

function objectType(s, path, indent = '') {
  if (s.additionalProperties !== false)
    throw new Error(`${path}: objects with fixed properties must set additionalProperties: false`);
  const req = new Set(s.required ?? []);
  if (Object.keys(s.properties).length === 0) return 'Readonly<Record<string, never>>';
  const lines = Object.entries(s.properties).map(
    ([k, v]) =>
      `${doc(v.description, indent + '  ')}${indent}  readonly ${k}${req.has(k) ? '' : '?'}: ${ts(v, `${path}.${k}`)};`,
  );
  return `{\n${lines.join('\n')}\n${indent}}`;
}

function generate() {
  const parts = [
    `// Generated by tools/contracts/gen-types.mjs from ${schemaFile}. Do not edit by hand:`,
    '// change the schema and run `pnpm contracts:types`.',
    '',
    "import type { MinorUnits } from '../money.ts';",
    '',
    `/** The contract version these types describe. */`,
    `export const TRACE_SCHEMA_MAJOR = 1;`,
    '',
    '/** Every event kind, in schema order. */',
    `export const EVENT_KINDS = ${JSON.stringify(defs.event.properties.kind.enum)} as const;`,
    '',
  ];
  for (const [name, def] of Object.entries(defs)) {
    const T = pascal(name);
    if (name in BRANDS) {
      parts.push(`declare const ${name}Brand: unique symbol;`);
      parts.push(
        `${doc(BRANDS[name])}export type ${T} = string & { readonly [${name}Brand]: true };`,
        '',
      );
      continue;
    }
    const isInterface = def.type === 'object' && def.properties && !def.allOf && !def.if;
    const body = isInterface ? objectType(def, name) : ts(def, name);
    const asInterface = isInterface && body.startsWith('{');
    parts.push(
      asInterface
        ? `${doc(def.description)}export interface ${T} ${body}`
        : `${doc(def.description)}export type ${T} = ${body};`,
      '',
    );
  }
  parts.push('/** What `run` returns: a trace, or an error object. Never a trap. */');
  parts.push('export type RunResult = Trace | TraceError;', '');
  return parts.join('\n');
}

const config = (await prettier.resolveConfig(join(root, outFile))) ?? {};
const text = await prettier.format(generate(), { ...config, filepath: join(root, outFile) });
if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(join(root, outFile), 'utf8');
  } catch {
    // missing file: reported below
  }
  if (current !== text) {
    console.log(`FAIL ${outFile} is out of date with ${schemaFile}; run pnpm contracts:types`);
    process.exitCode = 1;
  } else console.log(`ok   ${outFile} matches ${schemaFile}`);
} else {
  mkdirSync(dirname(join(root, outFile)), { recursive: true });
  writeFileSync(join(root, outFile), text);
  console.log(`wrote ${outFile}`);
}
