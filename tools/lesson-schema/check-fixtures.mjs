#!/usr/bin/env node
// Schema parity check for the lesson schema (P0-18, P0-82), the guide schema (P0-70) and the note
// schema (P0-34).
// `pnpm lesson:check` runs it.
//
// The emitted JSON Schema must judge every fixture in crates/lesson-schema/tests/ the way the
// Rust types do (`cargo test -p lesson-schema` checks the Rust side of the same headers):
//   valid/    accepted;
//   invalid/  rejected, with an error at or under the `# schema-path:` JSON Pointer;
//   rules/    accepted: these break a rule across fields (unique ids, references, supported
//             faults) that only Lesson::validate states, so the schema must not claim it.
// The TOML is read by the Rust `toml` crate (emit-schema --toml-to-json), so both sides parse
// the same bytes. A TOML float reaches JSON as a number like 120.0, which JSON.parse would
// turn into the integer 120; every float is replaced with a marker object first, so it fails
// the schema as Rust fails it (no lesson field accepts a float).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { emit, graphSchema, guideSchema, lessonSchema, noteSchema, root } from './emit.mjs';

const dir = join(root, 'crates/lesson-schema/tests');
const expect = { valid: true, invalid: false, rules: true };
const ajv = new Ajv2020({ strict: true, allErrors: true, allowUnionTypes: true });
const files = [];
let failures = 0;

/** Runs the valid/, invalid/ and rules/ TOML fixtures under `base` through `validate`. */
function checkToml(base, validate) {
  const tomls = Object.keys(expect).flatMap((sub) =>
    readdirSync(join(base, sub))
      .filter((f) => f.endsWith('.toml'))
      .sort()
      .map((f) => join(base, sub, f)),
  );
  const docs = JSON.parse(emit(['--toml-to-json', ...tomls]), (_key, value, ctx) =>
    typeof value === 'number' && !/^-?(0|[1-9][0-9]*)$/.test(ctx.source)
      ? { $float: ctx.source }
      : value,
  );
  for (const file of tomls) {
    const rel = relative(dir, file);
    const want = expect[relative(base, file).split('/')[0]];
    const ok = validate(docs[file]);
    const errors = validate.errors ?? [];
    let problem = '';
    if (ok !== want) {
      problem = want ? `rejected: ${ajv.errorsText(errors)}` : 'accepted, but Rust rejects it';
    } else if (!want) {
      const m = /^# schema-path: ?(.*)$/m.exec(readFileSync(file, 'utf8'));
      if (!m) problem = 'missing # schema-path: header';
      else if (
        !errors.some((e) => e.instancePath === m[1] || e.instancePath.startsWith(`${m[1]}/`))
      )
        problem = `no error at ${m[1] || '(root)'}: ${ajv.errorsText(errors)}`;
    }
    if (problem) {
      failures += 1;
      console.log(`FAIL ${rel}: ${problem}`);
    } else console.log(`ok   ${rel}`);
  }
  files.push(...tomls);
}

checkToml(dir, ajv.compile(lessonSchema()));

// Guides (P0-70): crates/lesson-schema/tests/guides/, with the same three folders and headers.
const guides = guideSchema();
const validateGuide = ajv.compile(guides);
checkToml(join(dir, 'guides'), validateGuide);

// The compiled guide: `sdc build` on the fixture tree must emit guide.json files that the
// schema's guideJson definition accepts, and emit the same bytes twice.
const validateGuideJson = ajv.compile({ $ref: `${guides.$id}#/$defs/guideJson` });
const builds = [1, 2].map((n) => {
  const out = mkdtempSync(join(tmpdir(), `sdc-guides-${n}-`));
  execFileSync(
    'cargo',
    [
      ...['run', '--quiet', '--locked', '-p', 'sdc', '--', 'build'],
      ...['--root', join(root, 'crates/sdc/tests/fixtures/guides/ok'), '--out', out],
    ],
    { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  return out;
});
const emitted = readdirSync(join(builds[0], 'guides')).sort();
if (emitted.length === 0) {
  failures += 1;
  console.log('FAIL sdc build emitted no guide.json for the fixture tree');
}
for (const id of emitted) {
  const [first, second] = builds.map((b) =>
    readFileSync(join(b, 'guides', id, 'guide.json'), 'utf8'),
  );
  const rel = `sdc build: guides/${id}/guide.json`;
  if (first !== second) {
    failures += 1;
    console.log(`FAIL ${rel}: two builds gave different bytes`);
  } else if (!validateGuideJson(JSON.parse(first))) {
    failures += 1;
    console.log(`FAIL ${rel}: ${ajv.errorsText(validateGuideJson.errors ?? [])}`);
  } else console.log(`ok   ${rel}`);
  files.push(rel);
}
for (const b of builds) rmSync(b, { recursive: true, force: true });

// The compiled lesson (P0-82): `sdc build` on the repository's lessons, and on the schema 1.2
// fixture tree (P0-83, every step companion) and the 1.3 one (P1-279, inspect), must emit lesson.json files that the schema's
// lessonJson definition accepts, and emit the same bytes twice.
const lessons = lessonSchema();
const validateLessonJson = ajv.compile({ $ref: `${lessons.$id}#/$defs/lessonJson` });
for (const [label, lessonRoot] of [
  ['sdc build', root],
  ['sdc build (1.2 fixture)', join(root, 'crates/sdc/tests/fixtures/companions')],
  ['sdc build (1.3 fixture)', join(root, 'crates/sdc/tests/fixtures/inspect')],
]) {
  const lessonBuilds = [1, 2].map((n) => {
    const out = mkdtempSync(join(tmpdir(), `sdc-lessons-${n}-`));
    execFileSync(
      'cargo',
      [
        ...['run', '--quiet', '--locked', '-p', 'sdc', '--', 'build'],
        ...['--root', lessonRoot, '--out', out],
      ],
      { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] },
    );
    return out;
  });
  const lessonIds = readdirSync(join(lessonBuilds[0], 'lessons')).sort();
  if (lessonIds.length === 0) {
    failures += 1;
    console.log(`FAIL ${label} emitted no lesson.json`);
  }
  for (const id of lessonIds) {
    const [first, second] = lessonBuilds.map((b) =>
      readFileSync(join(b, 'lessons', id, 'lesson.json'), 'utf8'),
    );
    const rel = `${label}: lessons/${id}/lesson.json`;
    if (first !== second) {
      failures += 1;
      console.log(`FAIL ${rel}: two builds gave different bytes`);
    } else if (!validateLessonJson(JSON.parse(first))) {
      failures += 1;
      console.log(`FAIL ${rel}: ${ajv.errorsText(validateLessonJson.errors ?? [])}`);
    } else console.log(`ok   ${rel}`);
    files.push(rel);
  }
  for (const b of lessonBuilds) rmSync(b, { recursive: true, force: true });
}

// The graph (P0-36): `sdc graph` on the seed vault must emit graph.json and fit-matrix.json that
// the graph schema accepts, and emit the same bytes twice.
const graphs = graphSchema();
ajv.addSchema(graphs);
const graphOuts = [1, 2].map((n) => {
  const out = mkdtempSync(join(tmpdir(), `sdc-graph-${n}-`));
  execFileSync(
    'cargo',
    [...['run', '--quiet', '--locked', '-p', 'sdc', '--', 'graph', '--root', root, '--out', out]],
    { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  return out;
});
for (const [file, def] of [
  ['graph.json', 'graph'],
  ['fit-matrix.json', 'fitMatrix'],
]) {
  const validate = ajv.compile({ $ref: `${graphs.$id}#/$defs/${def}` });
  const [first, second] = graphOuts.map((o) => readFileSync(join(o, file), 'utf8'));
  const rel = `sdc graph: ${file}`;
  if (first !== second) {
    failures += 1;
    console.log(`FAIL ${rel}: two runs gave different bytes`);
  } else if (!validate(JSON.parse(first))) {
    failures += 1;
    console.log(`FAIL ${rel}: ${ajv.errorsText(validate.errors ?? [])}`);
  } else console.log(`ok   ${rel}`);
  files.push(rel);
}
for (const o of graphOuts) rmSync(o, { recursive: true, force: true });

// Knowledge notes (P0-34): crates/lesson-schema/tests/fixtures/notes/ and the seed vault kb/.
// The frontmatter is read by the Rust reader (emit-schema --note-to-json), so both sides see
// the same values. valid/ and kb/ are accepted. An invalid/ note says in its `# schema:`
// header whether the schema states its rule: `reject`, or `accept` for the rules only
// parse_note checks (filename and id rules, and rules that compare two properties).
const walk = (d) =>
  readdirSync(d, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((e) =>
      e.isDirectory()
        ? walk(join(d, e.name))
        : e.name.endsWith('.md') && e.name !== 'README.md'
          ? [join(d, e.name)]
          : [],
    );
const noteDir = join(dir, 'fixtures/notes');
const noteFiles = [...walk(noteDir), ...walk(join(root, 'kb'))];
const noteDocs = JSON.parse(emit(['--note-to-json', ...noteFiles]));
const validateNote = ajv.compile(noteSchema());
for (const file of noteFiles) {
  const rel = relative(root, file);
  let want = true;
  if (file.startsWith(join(noteDir, 'invalid'))) {
    const m = /^# schema: (accept|reject)$/m.exec(readFileSync(file, 'utf8'));
    if (!m) {
      failures += 1;
      console.log(`FAIL ${rel}: missing # schema: header`);
      continue;
    }
    want = m[1] === 'accept';
  }
  const ok = validateNote(noteDocs[file]);
  if (ok !== want) {
    failures += 1;
    const why = want
      ? `rejected: ${ajv.errorsText(validateNote.errors ?? [])}`
      : 'accepted, but its header says the schema rejects it';
    console.log(`FAIL ${rel}: ${why}`);
  } else console.log(`ok   ${rel}`);
}
files.push(...noteFiles);

if (failures > 0) {
  console.log(`${failures} fixture(s) judged differently by the JSON Schema and the Rust types`);
  process.exitCode = 1;
} else console.log(`ok   ${files.length} fixtures: the JSON Schema agrees with the Rust types`);
