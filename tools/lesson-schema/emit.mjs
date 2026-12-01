// Runs the lesson-schema crate's `emit-schema` binary (P0-18). The JSON Schema is emitted from
// the Rust types at build time and never committed (AGENTS.md: no generated files), so every
// consumer goes through here. Needs the Rust toolchain from rust-toolchain.toml.
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Runs emit-schema with `args` and returns its standard output. */
export function emit(args = []) {
  return execFileSync(
    'cargo',
    ['run', '--quiet', '--locked', '-p', 'lesson-schema', '--bin', 'emit-schema', '--', ...args],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
}

/** The lesson JSON Schema, freshly emitted from the Rust types. */
export const lessonSchema = () => JSON.parse(emit());

/** The knowledge-note JSON Schema (P0-34), freshly emitted from the Rust vocabulary. */
export const noteSchema = () => JSON.parse(emit(['--note']));

/** The guide JSON Schema (P0-70): guide.toml at the root, the compiled guide under $defs. */
export const guideSchema = () => JSON.parse(emit(['--guide']));

/** The graph and fit-matrix JSON Schema (P0-36): `$defs/graph` and `$defs/fitMatrix`. */
export const graphSchema = () => JSON.parse(emit(['--graph']));
