#!/usr/bin/env node
// Schema parity check for the lesson schema (P0-18) and the note schema (P0-34).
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
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { emit, lessonSchema, noteSchema, root } from './emit.mjs';

const dir = join(root, 'crates/lesson-schema/tests');
const expect = { valid: true, invalid: false, rules: true };
const files = Object.keys(expect).flatMap((sub) =>
  readdirSync(join(dir, sub))
    .filter((f) => f.endsWith('.toml'))
    .sort()
    .map((f) => join(dir, sub, f)),
);

const docs = JSON.parse(emit(['--toml-to-json', ...files]), (_key, value, ctx) =>
  typeof value === 'number' && !/^-?(0|[1-9][0-9]*)$/.test(ctx.source)
    ? { $float: ctx.source }
    : value,
);

const ajv = new Ajv2020({ strict: true, allErrors: true, allowUnionTypes: true });
const validate = ajv.compile(lessonSchema());

let failures = 0;
for (const file of files) {
  const rel = relative(dir, file);
  const want = expect[rel.split('/')[0]];
  const ok = validate(docs[file]);
  const errors = validate.errors ?? [];
  let problem = '';
  if (ok !== want) {
    problem = want ? `rejected: ${ajv.errorsText(errors)}` : 'accepted, but Rust rejects it';
  } else if (!want) {
    const m = /^# schema-path: ?(.*)$/m.exec(readFileSync(file, 'utf8'));
    if (!m) problem = 'missing # schema-path: header';
    else if (!errors.some((e) => e.instancePath === m[1] || e.instancePath.startsWith(`${m[1]}/`)))
      problem = `no error at ${m[1] || '(root)'}: ${ajv.errorsText(errors)}`;
  }
  if (problem) {
    failures += 1;
    console.log(`FAIL ${rel}: ${problem}`);
  } else console.log(`ok   ${rel}`);
}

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
