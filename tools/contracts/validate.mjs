#!/usr/bin/env node
// Trace contract checker (P0-10, docs/trace-contract.md). `pnpm contracts:check` runs it.
//
// Every file in docs/contracts/examples/ must be accepted and every file in
// docs/contracts/examples/invalid/ must be rejected, for the reason that invalid/reasons.tsv
// names. A file whose name starts with `request-` is checked as a run request, `error-` as an
// error object, and anything else as a trace.
//
// A document is accepted only if it passes all three layers, the same ones every reader applies:
//   1. raw bounds: byte size, nesting depth, duplicate keys (JSON.parse would hide them);
//   2. the JSON Schema (draft 2020-12, Ajv in strict mode);
//   3. the rules a schema cannot state: sequence and time order, declared identifiers, edge
//      direction, message causality, unique markers, concurrency groups, the invariant
//      arithmetic, message content and links, currencies without a minor unit, and the fixed key
//      order that keeps output byte-stable.
// Usage: node tools/contracts/validate.mjs [FILE...]   (no arguments: the examples above)
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const schemaPath = join(root, 'docs/contracts/trace-v1.schema.json');
const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));

/** The minor version of the v1 schema this checker implements. */
export const READER_MINOR = 3;
/** The minor version that added quantity amounts to invariant events (ADR-002, issue #156). */
export const QUANTITY_AMOUNTS_MINOR = 1;
/** The minor version that added the "at-most" bound to invariant events (ADR-002, issue #156). */
export const AT_MOST_BOUND_MINOR = 2;
/** The minor version that added message content and links to send events (ADR-016). */
export const MESSAGE_CONTENT_MINOR = 3;
/** The kinds of message `content.format` can name. One list for every model (ADR-016). */
export const CONTENT_FORMATS = Object.freeze([
  'http-request',
  'http-response',
  'queue-message',
  'file-record',
]);

export const LIMITS = Object.freeze({
  traceBytes: 16 * 1024 * 1024,
  requestBytes: 64 * 1024,
  depth: 10,
});
// ISO 4217 codes with no defined minor unit (ADR-002 rule 3): never valid in money.
// u64 max: the seed is a u64 in the engine; a longer decimal string fits the schema but not Rust.
const U64_MAX = 18446744073709551615n;
const checkSeed = (seed, problems) => {
  if (BigInt(seed) > U64_MAX) problems.push(`seed ${seed} is larger than a u64`);
};
const NO_MINOR_UNIT = new Set([
  'XAG',
  'XAU',
  'XBA',
  'XBB',
  'XBC',
  'XBD',
  'XDR',
  'XPD',
  'XPT',
  'XSU',
  'XTS',
  'XUA',
  'XXX',
]);

const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, allErrors: false });
ajv.addSchema(schema, 'trace-v1');
const validators = {
  trace: ajv.getSchema('trace-v1#/$defs/trace'),
  error: ajv.getSchema('trace-v1#/$defs/error'),
  request: ajv.getSchema('trace-v1#/$defs/request'),
};

// Characters no string may contain (issue #89, ASP-58): control characters (Cc), the bidirectional
// controls and every other format character (Cf) except U+200C and U+200D, U+2028 and U+2029, and
// noncharacters. Every string in a document is either a slug, a currency or another pattern
// that already excludes these, or free text, so the check covers all strings, keys included.
// The same list is in sim-core (`is_forbidden_text_char`) and lesson-schema (`Text`).
const FORBIDDEN = [
  [0x0, 0x1f],
  [0x7f, 0x9f],
  [0xad, 0xad],
  [0x600, 0x605],
  [0x61c, 0x61c],
  [0x6dd, 0x6dd],
  [0x70f, 0x70f],
  [0x890, 0x891],
  [0x8e2, 0x8e2],
  [0x180e, 0x180e],
  [0x200b, 0x200b],
  [0x200e, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x2064],
  [0x2066, 0x206f],
  [0xfdd0, 0xfdef],
  [0xfeff, 0xfeff],
  [0xfff9, 0xfffb],
  [0x110bd, 0x110bd],
  [0x110cd, 0x110cd],
  [0x13430, 0x1343f],
  [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a],
  [0xe0001, 0xe0001],
  [0xe0020, 0xe007f],
];
/** The first forbidden code point of `str` as upper-case hex, or null. */
export function forbiddenChar(str) {
  for (const ch of str) {
    const u = ch.codePointAt(0);
    if ((u & 0xfffe) === 0xfffe || FORBIDDEN.some(([lo, hi]) => u >= lo && u <= hi))
      return u.toString(16).toUpperCase().padStart(4, '0');
  }
  return null;
}

// Layer 1. A small JSON parser that also enforces depth and rejects duplicate keys.
function parseStrict(text) {
  let i = 0;
  const fail = (msg) => {
    throw new Error(`${msg} at byte ${i}`);
  };
  const ws = () => {
    while (i < text.length && ' \t\n\r'.includes(text[i])) i++;
  };
  const value = (depth) => {
    if (depth > LIMITS.depth) fail(`nesting deeper than ${LIMITS.depth}`);
    ws();
    const c = text[i];
    if (c === '{') {
      i++;
      const out = {};
      const seen = new Set();
      ws();
      if (text[i] === '}') return (i++, out);
      for (;;) {
        ws();
        if (text[i] !== '"') fail('expected a key');
        const key = string();
        if (seen.has(key)) fail(`duplicate key "${key}"`);
        // `out.__proto__ = v` would set the prototype instead of a key, and the schema would then
        // see inherited fields. No contract key is `__proto__`, so it is refused outright, and every
        // key is defined as an own property.
        if (key === '__proto__') fail('key "__proto__" is not allowed');
        seen.add(key);
        ws();
        if (text[i++] !== ':') fail('expected ":"');
        Object.defineProperty(out, key, {
          value: value(depth + 1),
          enumerable: true,
          writable: true,
          configurable: true,
        });
        ws();
        if (text[i] === ',') {
          i++;
          continue;
        }
        if (text[i] === '}') return (i++, out);
        fail('expected "," or "}"');
      }
    }
    if (c === '[') {
      i++;
      const out = [];
      ws();
      if (text[i] === ']') return (i++, out);
      for (;;) {
        out.push(value(depth + 1));
        ws();
        if (text[i] === ',') {
          i++;
          continue;
        }
        if (text[i] === ']') return (i++, out);
        fail('expected "," or "]"');
      }
    }
    if (c === '"') return string();
    const m = /^(-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?|true|false|null)/.exec(
      text.slice(i, i + 400),
    );
    if (!m) fail('unexpected token');
    // The contract has no fractional numbers: every JSON number is a plain integer, so one value
    // has one spelling (no 1.0, 1e3 or -0) and output stays byte-stable.
    if (m[3] !== undefined || m[4] !== undefined || m[0] === '-0')
      fail(`number ${m[0]} is not a plain integer`);
    i += m[0].length;
    return JSON.parse(m[0]);
  };
  const string = () => {
    const start = i;
    i++;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    if (i >= text.length) fail('unterminated string');
    i++;
    const str = JSON.parse(text.slice(start, i));
    // A lone surrogate (\ud800 with no pair) is valid JSON but not valid UTF-8, so a Rust reader
    // would refuse what this one accepts.
    if (!str.isWellFormed()) fail('string with a lone surrogate');
    const hidden = forbiddenChar(str);
    if (hidden !== null) fail(`string with a forbidden character (U+${hidden})`);
    return str;
  };
  const out = value(1);
  ws();
  if (i !== text.length) fail('trailing data');
  return out;
}

// Layer 3 helpers.
const ORDER = {
  trace: ['schema_version', 'model', 'scenario', 'seed', 'faults', 'actors', 'edges', 'events'],
  request: ['schema_version', 'model', 'scenario', 'seed', 'params', 'faults'],
  error: ['schema_version', 'error'],
  errorBody: ['code', 'message', 'path'],
  event: ['seq', 't', 'kind', 'actor', 'edge', 'concurrent', 'marker', 'payload'],
  actor: ['id', 'kind'],
  edge: ['id', 'from', 'to'],
  fault: ['id', 'kind', 'target', 'params'],
  money: ['minor', 'currency'],
  quantity: ['qty', 'unit'],
  change: ['field', 'from', 'to'],
  content: ['format', 'line', 'headers', 'body'],
};
const payloadOrder = (kind) =>
  Object.keys(schema.$defs[`event-${kind}`].properties.payload.properties);

function checkOrder(obj, order, where, problems) {
  const keys = Object.keys(obj);
  const ranked = keys.map((k) => order.indexOf(k));
  for (let n = 1; n < ranked.length; n++) {
    if (ranked[n] < ranked[n - 1]) {
      problems.push(
        `${where}: key "${keys[n]}" is out of order (expected ${order.filter((k) => keys.includes(k)).join(', ')})`,
      );
      return;
    }
  }
}

function checkValue(v, where, problems) {
  if (v && typeof v === 'object') {
    if ('minor' in v) checkMoney(v, where, problems);
    if ('qty' in v) checkOrder(v, ORDER.quantity, where, problems);
  }
}

function checkMoney(m, where, problems) {
  checkOrder(m, ORDER.money, where, problems);
  if (NO_MINOR_UNIT.has(m.currency))
    problems.push(`${where}: currency ${m.currency} has no minor unit`);
}

function checkFields(fields, where, problems) {
  for (const [k, v] of Object.entries(fields ?? {})) checkValue(v, `${where}.${k}`, problems);
}

/**
 * The rules of `content` (since 1.3, ADR-016): a known format; each part in ascending order of
 * name; one header name in one spelling only; no body field that is both a value and a level;
 * and `key` and `amount` equal to the same fields in `content`, when both exist.
 */
function checkContent(p, where, problems) {
  const { content } = p;
  checkOrder(content, ORDER.content, where, problems);
  if (!CONTENT_FORMATS.includes(content.format))
    problems.push(`${where}: unknown format ${content.format}`);
  for (const part of ['line', 'headers', 'body']) {
    const names = Object.keys(content[part] ?? {});
    // Names are ASCII and start with a letter, so this order is the byte order, and no name is an
    // integer key, which a JavaScript object would move to the front.
    if (names.some((name, n) => n > 0 && name < names[n - 1]))
      problems.push(`${where}.${part}: names are not in ascending order`);
    checkFields(content[part], `${where}.${part}`, problems);
  }
  const headers = new Map();
  for (const [name, value] of Object.entries(content.headers ?? {})) {
    const lower = name.toLowerCase();
    if (headers.has(lower)) problems.push(`${where}.headers: ${name} is there twice`);
    headers.set(lower, value);
  }
  const body = new Map(Object.entries(content.body ?? {}));
  for (const name of body.keys())
    for (let dot = name.indexOf('.'); dot > 0; dot = name.indexOf('.', dot + 1))
      if (body.has(name.slice(0, dot)))
        problems.push(`${where}.body: ${name.slice(0, dot)} is both a value and a level`);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const [field, found] of [
    ['key', headers.get('idempotency-key')],
    ['key', body.get('key')],
    ['amount', body.get('amount')],
  ])
    if (p[field] !== undefined && found !== undefined && !same(p[field], found))
      problems.push(`${where}: ${field} in the content differs from payload.${field}`);
}

function semanticTrace(trace) {
  const problems = [];
  const minor = Number(/^1\.(\d+)$/.exec(trace.schema_version)?.[1] ?? 0);
  checkOrder(trace, ORDER.trace, 'trace', problems);
  checkSeed(trace.seed, problems);
  const actors = new Map();
  const edges = new Map();
  for (const [n, a] of trace.actors.entries()) {
    checkOrder(a, ORDER.actor, `actors[${n}]`, problems);
    if (actors.has(a.id)) problems.push(`actors[${n}]: duplicate id ${a.id}`);
    actors.set(a.id, a);
  }
  for (const [n, e] of trace.edges.entries()) {
    checkOrder(e, ORDER.edge, `edges[${n}]`, problems);
    if (edges.has(e.id) || actors.has(e.id)) problems.push(`edges[${n}]: duplicate id ${e.id}`);
    if (!actors.has(e.from) || !actors.has(e.to))
      problems.push(`edges[${n}]: unknown actor in ${e.from} -> ${e.to}`);
    edges.set(e.id, e);
  }
  for (const [n, f] of trace.faults.entries()) {
    checkOrder(f, ORDER.fault, `faults[${n}]`, problems);
    if (!actors.has(f.target) && !edges.has(f.target))
      problems.push(`faults[${n}]: unknown target ${f.target}`);
    checkFields(f.params, `faults[${n}].params`, problems);
  }
  const sent = new Map();
  const received = new Set();
  const markers = new Set();
  const groups = new Map();
  let lastT = 0;
  for (const [n, ev] of trace.events.entries()) {
    const at = `events[${n}]`;
    checkOrder(ev, ORDER.event, at, problems);
    checkOrder(ev.payload, payloadOrder(ev.kind), `${at}.payload`, problems);
    if (ev.seq !== n) problems.push(`${at}: seq ${ev.seq}, expected ${n}`);
    if (ev.t < lastT) problems.push(`${at}: time ${ev.t} is before the previous event's ${lastT}`);
    lastT = ev.t;
    if (ev.actor !== undefined && !actors.has(ev.actor))
      problems.push(`${at}: unknown actor ${ev.actor}`);
    if (ev.edge !== undefined && !edges.has(ev.edge))
      problems.push(`${at}: unknown edge ${ev.edge}`);
    if (ev.marker !== undefined) {
      if (markers.has(ev.marker)) problems.push(`${at}: marker ${ev.marker} is used twice`);
      markers.add(ev.marker);
    }
    if (ev.concurrent !== undefined)
      groups.set(ev.concurrent, (groups.get(ev.concurrent) ?? 0) + 1);
    const p = ev.payload;
    const edge = edges.get(ev.edge);
    switch (ev.kind) {
      case 'send':
        if (edge && edge.from !== ev.actor)
          problems.push(`${at}: ${ev.actor} sends on ${ev.edge}, which starts at ${edge.from}`);
        if (sent.has(p.msg))
          problems.push(
            `${at}: msg ${p.msg} was already sent; a duplicate gets its own msg and duplicate_of`,
          );
        if (p.duplicate_of !== undefined && !sent.has(p.duplicate_of))
          problems.push(`${at}: duplicate_of ${p.duplicate_of} was never sent`);
        if (p.amount) checkMoney(p.amount, `${at}.payload.amount`, problems);
        for (const field of ['reply_to', 'made_from', 'content'])
          if (p[field] !== undefined && minor < MESSAGE_CONTENT_MINOR)
            problems.push(
              `${at}: ${field} needs schema_version 1.${MESSAGE_CONTENT_MINOR} or later`,
            );
        for (const field of ['reply_to', 'made_from']) {
          // An actor can answer or forward only a message that it received. A reply goes back to
          // the actor that sent the request.
          if (p[field] === undefined) continue;
          const source = sent.get(p[field]);
          const route = edges.get(source?.edge);
          if (!source) problems.push(`${at}: ${field} ${p[field]} was never sent`);
          else if (route?.to !== ev.actor || !received.has(`${source.edge}\u0000${p[field]}`))
            problems.push(`${at}: ${ev.actor} did not receive ${p[field]}, which ${field} names`);
          else if (field === 'reply_to' && edge && edge.to !== route.from)
            problems.push(`${at}: the reply to ${p[field]} does not go back to ${route.from}`);
        }
        if (p.content) checkContent(p, `${at}.payload.content`, problems);
        sent.set(p.msg, ev);
        break;
      case 'receive':
      case 'drop': {
        const s = sent.get(p.msg);
        if (!s) problems.push(`${at}: msg ${p.msg} was never sent`);
        else if (s.edge !== ev.edge)
          problems.push(`${at}: msg ${p.msg} was sent on ${s.edge}, not ${ev.edge}`);
        if (ev.kind === 'receive' && edge && edge.to !== ev.actor)
          problems.push(`${at}: ${ev.actor} receives on ${ev.edge}, which ends at ${edge.to}`);
        if (ev.kind === 'receive') {
          // A second receive of one message id on one edge is a later delivery of the same
          // message (a duplicate-delivery fault) and must say so with `duplicate: true`. On a
          // first receive the flag is allowed only for a copy a fault made, whose send had
          // `duplicate_of`. The Rust recorder enforces both (AlreadyReceived,
          // DuplicateFlagOnOriginal).
          const key = `${ev.edge}\u0000${p.msg}`;
          if (received.has(key) && p.duplicate !== true)
            problems.push(
              `${at}: msg ${p.msg} was already received on ${ev.edge} without duplicate: true`,
            );
          if (
            !received.has(key) &&
            p.duplicate === true &&
            s &&
            s.payload.duplicate_of === undefined
          )
            problems.push(
              `${at}: msg ${p.msg} is a first delivery marked duplicate: true, but its send has no duplicate_of`,
            );
          received.add(key);
        }
        break;
      }
      case 'timeout':
        if (!sent.has(p.msg))
          problems.push(`${at}: timeout for msg ${p.msg}, which was never sent`);
        break;
      case 'row-insert':
        checkFields(p.row, `${at}.payload.row`, problems);
        break;
      case 'row-update':
        for (const [c, ch] of p.changes.entries()) {
          checkOrder(ch, ORDER.change, `${at}.payload.changes[${c}]`, problems);
          checkValue(ch.from, `${at}.payload.changes[${c}].from`, problems);
          checkValue(ch.to, `${at}.payload.changes[${c}].to`, problems);
        }
        break;
      case 'post-entry':
        checkMoney(p.amount, `${at}.payload.amount`, problems);
        break;
      case 'invariant': {
        // Since 1.1 the three amounts may be quantities (issue #156): all money in one
        // currency, or all quantities in one unit. The arithmetic is the same on either. Since
        // 1.2 a quantity may carry bound "at-most": the discrepancy is then the overrun.
        const amounts = ['measured', 'expected', 'discrepancy'].map((k) => [k, p[k]]);
        const isMoney = amounts.map(([, a]) => 'minor' in a);
        for (const [k, a] of amounts) {
          if ('minor' in a) checkMoney(a, `${at}.payload.${k}`, problems);
          else checkOrder(a, ORDER.quantity, `${at}.payload.${k}`, problems);
        }
        const value = (a) => BigInt('minor' in a ? a.minor : a.qty);
        if (isMoney.some((m) => !m) && minor < QUANTITY_AMOUNTS_MINOR)
          problems.push(
            `${at}: quantity amounts need schema_version 1.${QUANTITY_AMOUNTS_MINOR} or later`,
          );
        const atMost = p.bound === 'at-most';
        if (p.bound !== undefined && minor < AT_MOST_BOUND_MINOR)
          problems.push(`${at}: bound needs schema_version 1.${AT_MOST_BOUND_MINOR} or later`);
        if (atMost && isMoney.some((m) => m))
          problems.push(`${at}: bound at-most applies to quantity amounts only`);
        const scale = new Set(
          amounts.map(([, a]) => ('minor' in a ? `money ${a.currency}` : `unit ${a.unit}`)),
        );
        if (isMoney.some((m) => m !== isMoney[0]))
          problems.push(
            `${at}: measured, expected and discrepancy must be all money or all quantities`,
          );
        else if (scale.size !== 1)
          problems.push(
            isMoney[0]
              ? `${at}: measured, expected and discrepancy must share one currency`
              : `${at}: measured, expected and discrepancy must share one unit`,
          );
        else if (atMost) {
          const over = value(p.measured) - value(p.expected);
          if ((over > 0n ? over : 0n) !== value(p.discrepancy))
            problems.push(`${at}: under bound at-most, discrepancy must be the overrun`);
        } else if (value(p.measured) - value(p.expected) !== value(p.discrepancy))
          problems.push(`${at}: discrepancy must equal measured minus expected`);
        const zero = value(p.discrepancy) === 0n;
        if (zero !== (p.status === 'holds'))
          problems.push(
            `${at}: status ${p.status} disagrees with discrepancy ${value(p.discrepancy)}`,
          );
        break;
      }
      default:
        break;
    }
  }
  for (const [g, count] of groups)
    if (count < 2) problems.push(`concurrent group ${g} has only one event`);
  return problems;
}

function semanticRequest(req) {
  const problems = [];
  checkOrder(req, ORDER.request, 'request', problems);
  checkSeed(req.seed, problems);
  checkFields(req.params, 'request.params', problems);
  for (const [n, f] of (req.faults ?? []).entries()) {
    checkOrder(f, ORDER.fault, `faults[${n}]`, problems);
    checkFields(f.params, `faults[${n}].params`, problems);
  }
  return problems;
}

/** Check one document. Returns a list of problems; empty means accepted. */
export function check(text, type) {
  const limit = type === 'request' ? LIMITS.requestBytes : LIMITS.traceBytes;
  if (Buffer.byteLength(text, 'utf8') > limit) return [`larger than ${limit} bytes`];
  let doc;
  try {
    doc = parseStrict(text);
  } catch (err) {
    return [err.message];
  }
  // Version rule (docs/trace-contract.md, "Versioning and migration"): this checker is for
  // producers and committed examples, so it accepts only the minor version it was built for. A
  // player reading a newer minor of a known major uses the tolerant rules described there.
  const version = /^1\.(\d+)$/.exec(doc?.schema_version ?? '');
  if (version && Number(version[1]) > READER_MINOR)
    return [`schema_version ${doc.schema_version} is newer than this checker (1.${READER_MINOR})`];
  const validate = validators[type];
  if (!validate(doc)) {
    return (validate.errors ?? []).map((e) => `schema: ${e.instancePath || '/'} ${e.message}`);
  }
  if (type === 'trace') return semanticTrace(doc);
  if (type === 'request') return semanticRequest(doc);
  const problems = [];
  checkOrder(doc, ORDER.error, 'error', problems);
  checkOrder(doc.error, ORDER.errorBody, 'error.error', problems);
  return problems;
}

const typeOf = (file) =>
  basename(file).startsWith('request-')
    ? 'request'
    : basename(file).startsWith('error-')
      ? 'error'
      : 'trace';

function main(args) {
  const dir = join(root, 'docs/contracts/examples');
  const listed = (d) =>
    readdirSync(d)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => join(d, f));
  const cases = args.length
    ? args.map((f) => ({ file: f, valid: true }))
    : [
        ...listed(dir).map((file) => ({ file, valid: true })),
        ...listed(join(dir, 'invalid')).map((file) => ({ file, valid: false })),
      ];
  // Each invalid example names the phrase its rejection must contain (reasons.tsv).
  const reasons = new Map();
  if (!args.length) {
    for (const line of readFileSync(join(dir, 'invalid', 'reasons.tsv'), 'utf8').split('\n')) {
      if (!line || line.startsWith('#')) continue;
      const [file, phrase] = line.split('\t');
      reasons.set(file, phrase);
    }
  }
  let failed = 0;
  for (const { file, valid } of cases) {
    const problems = check(readFileSync(file, 'utf8'), typeOf(file));
    const name = file.slice(root.length + 1);
    const phrase = reasons.get(basename(file));
    if (valid && problems.length) {
      failed++;
      console.log(`FAIL ${name} should be valid:\n  ${problems.join('\n  ')}`);
    } else if (!valid && !problems.length) {
      failed++;
      console.log(`FAIL ${name} should be rejected but passed`);
    } else if (!valid && phrase === undefined) {
      failed++;
      console.log(`FAIL ${name} has no line in invalid/reasons.tsv`);
    } else if (!valid && !problems.some((p) => p.includes(phrase))) {
      failed++;
      console.log(
        `FAIL ${name} was rejected for another reason:\n  ${problems.join('\n  ')}\n  expected: ${phrase}`,
      );
    } else {
      console.log(`ok   ${name}${valid ? '' : ` (rejected: ${problems[0]})`}`);
    }
  }
  console.log(
    failed
      ? `${failed} of ${cases.length} failed`
      : `all ${cases.length} contract cases behave as expected`,
  );
  return failed ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
