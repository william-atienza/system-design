// The player's JavaScript is split by page and feature (P0-84, docs/budgets.md). The size itself
// is `pnpm budget:size` on the built site; these tests pin the structure that makes it small:
// the core mount knows nothing of the features, each feature is a plain script that a component
// emits only where the page uses it, and only the files of LAZY load code with `import()` (ADR-014).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { plainImport } from '../src/lib/plain-import.ts';

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const SITE = fileURLToPath(new URL('..', import.meta.url));
const code = (path: string): string => read(path).replace(/^\s*\/\/.*$/gm, '');

void test('the core mount imports no feature: no re-run, seed, fragment, deck or compare', () => {
  const source = code('../src/player/mount.ts');
  for (const name of [
    'rerunLesson',
    'WasmLoader',
    'mountCompare',
    'mountFaultDeck',
    'parseFragment',
    'formatFragment',
    'mountSeedControl',
    './seed.ts',
    './rerun.ts',
    './compare.ts',
  ]) {
    assert.ok(!source.includes(name), name);
  }
  // Deep imports only: no barrel, so the package's one side effect is not pulled in by accident.
  for (const [, from] of source.matchAll(/from '(@sda\/player[^']*)'/g)) {
    assert.ok(['@sda/player/element', '@sda/player/card', '@sda/player/core'].includes(from ?? ''));
  }
  assert.ok(!/from '@sda\/player'/.test(source));
  for (const file of ['hero.ts', 'seed.ts', 'rerun.ts', 'compare.ts']) {
    assert.ok(!/from '@sda\/player'/.test(code(`../src/player/${file}`)), file);
  }
});

/**
 * The files that load a panel when the reader opens it (ADR-014), and what each loads. A new line
 * here is a review point: it adds code that the reader waits for.
 */
const LAZY: Readonly<Record<string, readonly string[]>> = {
  'src/player/compare.ts': ['../../../player/src/compare/mode.ts'],
  'src/player/inspect.ts': ['./inspect-panel.ts'],
};

void test('only the files of the allow-list load code with import(), each a literal path', () => {
  const found: Record<string, string[]> = {};
  const walk = (dir: string): void => {
    for (const entry of readdirSync(join(SITE, dir), { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (/\.(ts|astro)$/.test(entry.name)) {
        const source = code(`../${path}`);
        const calls = source.match(/\bimport\s*\(/g) ?? [];
        if (calls.length === 0) continue;
        found[path] = [...source.matchAll(/\bimport\('([^']+)'\)/g)].map(([, to]) => to ?? '');
        assert.equal(found[path].length, calls.length, `${path}: import() of a literal path only`);
      }
    }
  };
  for (const dir of ['src/player', 'src/scripts', 'src/components', 'src/layouts', 'src/pages'])
    walk(dir);
  assert.deepEqual(found, LAZY);
});

void test('each feature script is emitted only where the page uses the feature', () => {
  const page = read('../src/components/LessonPlayer.astro');
  // The core script comes first: scripts run in document order, so no feature delays the first frame.
  assert.match(page, /<MountScript \/>\n\{wasm && <RerunScript \/>\}/);
  assert.match(read('../src/components/MountScript.astro'), /import '..\/player\/mount\.ts';/);
  assert.doesNotMatch(page, /<script/);
  assert.match(page, /\{wasm && <RerunScript \/>\}/);
  assert.match(page, /\{data\.compare && <CompareScript \/>\}/);
  // The accents (P1-148) go on every mount but one with a re-run, which has no room for them.
  assert.match(page, /^const accents = !wasm;$/m);
  // The camera (P1-147) joins the accents' hook, so it goes where they go and comes after them, in
  // the same script.
  assert.match(page, /^const camera = accents;$/m);
  assert.match(page, /^\{accents && <AccentCameraScript \/>\}$/m);
  assert.deepEqual(importsOf(code('../src/player/accents-camera.ts')), [
    './accents.ts',
    './camera.ts',
  ]);
  // The payload inspector (P1-280) goes only on a lesson with a marked step.
  assert.match(
    page,
    /^const inspect = parts === true && lesson\.steps\.some\(\(step\) => step\.inspect === true\);$/m,
  );
  assert.match(page, /^\{inspect && <InspectScript \/>\}$/m);
  // The home page mounts the player itself, with the same script and the class of its style sheet.
  const home = read('../src/pages/[lang]/index.astro');
  assert.match(home, /\{hero && <MountScript \/>\}\s+\{hero && <AccentCameraScript \/>\}/);
  assert.match(home, /class="hero-view has-accents"/);
  const scripts: readonly (readonly [string, string])[] = [
    ['RerunScript', 'rerun'],
    ['CompareScript', 'compare'],
    ['LessonScript', 'lesson-page'],
    ['AccentCameraScript', 'accents-camera'],
    ['InspectScript', 'inspect'],
  ];
  // One script for the parts of each lesson page (P1-305): three files cost about 220 B more.
  assert.deepEqual(importsOf(code('../src/player/lesson-page.ts')), [
    './no-rerun.ts',
    './hops.ts',
    './reading-list.ts',
  ]);
  for (const [component, script] of scripts) {
    const source = read(`../src/components/${component}.astro`);
    assert.match(source, new RegExp(`<script>\\s+import '../player/${script}\\.ts';\\s+</script>`));
    assert.ok(!source.includes('<div') && !source.includes('<p'), `${component} has no markup`);
  }
});

void test('the shell is one module script, and the theme init stays a classic head script', () => {
  const base = read('../src/layouts/Base.astro');
  assert.match(base, /<script is:inline src=\{themeInit\}><\/script>/);
  const shell = code('../src/scripts/shell.ts');
  for (const part of ["'./theme-switch.ts'", 'watchOnline', 'startServiceWorker']) {
    assert.ok(shell.includes(part), part);
  }
  for (const name of ['ThemeSwitch', 'OfflineIndicator']) {
    assert.ok(!read(`../src/components/${name}.astro`).toLowerCase().includes('<script'), name);
  }
  // The shell script sits in the layout, not in UpdatePrompt: csp:check finds its chunk by content
  // (src/security/check.ts SHELL_SIGNATURE), so no file name carries an exemption.
  assert.ok(!read('../src/components/UpdatePrompt.astro').toLowerCase().includes('<script'));
  const blocks = scriptBlocks(base);
  assert.equal(blocks.length, 1);
  assert.deepEqual(importsOf(blocks[0] ?? ''), ['../scripts/shell.ts']);
});

/**
 * The bodies of the `<script>` blocks that Astro bundles (no attributes; `is:inline` and the like
 * stay as written). Plain string search on the lower-cased text, so `<SCRIPT>` counts too.
 */
function scriptBlocks(source: string): string[] {
  const lower = source.toLowerCase();
  const out: string[] = [];
  for (let at = lower.indexOf('<script>'); at >= 0; at = lower.indexOf('<script>', at + 1)) {
    const end = lower.indexOf('</script', at);
    assert.ok(end > at, 'an unclosed <script>');
    out.push(source.slice(at + '<script>'.length, end));
  }
  return out;
}

/** The modules a page script imports, one `import '...';` statement per line. */
function importsOf(body: string): string[] {
  return body
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('import '))
    .map((line) => /^import '([^']+)';$/.exec(line)?.[1] ?? line);
}

// ---- The shared chunk of astro.config.mjs (advancedChunks: the core mount, minShareCount 2) ----

const REPO = join(SITE, '../..');

/** Every page script the site emits: the one import of each `<script>` block in a component. */
function pageScripts(): Record<string, string> {
  const input: Record<string, string> = {};
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.astro')) {
        for (const body of scriptBlocks(readFileSync(path, 'utf8'))) {
          const imports = importsOf(body);
          assert.equal(imports.length, 1, `${path}: one import per page script`);
          const target = join(dirname(path), imports[0] ?? '');
          input[relative(SITE, path).replace(/\W+/g, '_')] = target;
        }
      }
    }
  };
  walk(join(SITE, 'src'));
  return input;
}

interface Chunk {
  readonly type: string;
  readonly name: string;
  readonly isEntry: boolean;
  readonly moduleIds: readonly string[];
  readonly code: string;
}
type ViteBuild = (
  config: object,
) => Promise<{ output: readonly Chunk[] } | { output: readonly Chunk[] }[]>;

// The modules the bundler puts in the shared `player` chunk. A change to this list is a review
// point: a module that moves in or out changes what every page loads (the size budget), and the
// shell's modules must stay out, since csp:check pins the shell chunk's loads by its content.
const SHARED: readonly string[] = [
  'packages/player/src/a11y/layer.ts',
  'packages/player/src/a11y/live.ts',
  'packages/player/src/a11y/reduced-driver.ts',
  'packages/player/src/a11y/sentences.ts',
  'packages/player/src/a11y/table.ts',
  'packages/player/src/a11y/transcript.ts',
  'packages/player/src/anim/accents.ts',
  'packages/player/src/anim/driver.ts',
  'packages/player/src/anim/null-driver.ts',
  'packages/player/src/anim/waapi-driver.ts',
  'packages/player/src/card/checklist.ts',
  'packages/player/src/card/content.ts',
  'packages/player/src/card/glyph.ts',
  'packages/player/src/card/missing.ts',
  'packages/player/src/card/panel.ts',
  'packages/player/src/card/prose.ts',
  'packages/player/src/card/state-diff.ts',
  'packages/player/src/card/step-card.ts',
  'packages/player/src/card/types.ts',
  'packages/player/src/element.ts',
  'packages/player/src/errors.ts',
  'packages/player/src/format-ms.ts',
  'packages/player/src/generated/lesson-v1.ts',
  'packages/player/src/generated/trace-v1.ts',
  'packages/player/src/glyphs/key-tag.ts',
  'packages/player/src/glyphs/stamps.ts',
  'packages/player/src/icon.ts',
  'packages/player/src/invariant-bar/bar.ts',
  'packages/player/src/invariant-bar/quantity.ts',
  'packages/player/src/invariant-bar/state.ts',
  'packages/player/src/money.ts',
  'packages/player/src/player/events.ts',
  'packages/player/src/player/frames.ts',
  'packages/player/src/player/player.ts',
  'packages/player/src/player/prefetch.ts',
  'packages/player/src/render/renderer.ts',
  'packages/player/src/render/svg/chip.ts',
  'packages/player/src/render/svg/constants.ts',
  'packages/player/src/render/svg/context.ts',
  'packages/player/src/render/svg/edge-router.ts',
  'packages/player/src/render/svg/edge.ts',
  'packages/player/src/render/svg/glyphs.ts',
  'packages/player/src/render/svg/mon7.ts',
  'packages/player/src/render/svg/motion.ts',
  'packages/player/src/render/svg/node.ts',
  'packages/player/src/render/svg/packet.ts',
  'packages/player/src/render/svg/patch.ts',
  'packages/player/src/render/svg/renderer.ts',
  'packages/player/src/render/svg/rest.ts',
  'packages/player/src/render/svg/reuse.ts',
  'packages/player/src/render/svg/scene.ts',
  'packages/player/src/render/svg/store-table.ts',
  'packages/player/src/render/svg/vtree.ts',
  'packages/player/src/render/svg/zones.ts',
  'packages/player/src/run-values.ts',
  'packages/player/src/scene/reducer.ts',
  'packages/player/src/scene/spec.ts',
  'packages/player/src/scene/vocabulary.ts',
  'packages/player/src/scheduler/budgets.ts',
  'packages/player/src/scheduler/motion.ts',
  'packages/player/src/scheduler/scenarios.ts',
  'packages/player/src/scheduler/text-rule.ts',
  'packages/player/src/scheduler/timeline.ts',
  'packages/player/src/scheduler/trace-check.ts',
  'packages/player/src/settings.ts',
  'packages/player/src/transport/key-dialog.ts',
  'packages/player/src/transport/keymap.ts',
  'packages/player/src/transport/menu.ts',
  'packages/player/src/transport/route.ts',
  'packages/player/src/transport/transport.ts',
  'packages/site/src/player/mount.ts',
];

void test('the shared chunk holds exactly the pinned modules, and the shell shares nothing', async () => {
  // Vite is Astro's own copy (no new dependency); the groups are read from astro.config.mjs.
  const require = createRequire(import.meta.url);
  const vitePath = createRequire(require.resolve('astro')).resolve('vite');
  const { build } = (await import(pathToFileURL(vitePath).href)) as { build: ViteBuild };
  const config = (await import(new URL('../astro.config.mjs', import.meta.url).href)) as {
    default: { vite: { define: object; build: { rolldownOptions: { output: object } } } };
  };
  // As in Astro, the entry of a page script is a virtual module that imports the script's module.
  const scripts = pageScripts();
  const PREFIX = '\0page-script:';
  const entries = {
    name: 'page-scripts',
    resolveId: (id: string) => (id.startsWith(PREFIX) ? id : null),
    load: (id: string) =>
      id.startsWith(PREFIX)
        ? `import ${JSON.stringify(scripts[id.slice(PREFIX.length)] ?? '')};`
        : null,
  };
  const input = Object.fromEntries(Object.keys(scripts).map((name) => [name, PREFIX + name]));
  const result = await build({
    configFile: false,
    root: SITE,
    logLevel: 'silent',
    define: config.default.vite.define,
    plugins: [entries, plainImport()],
    build: {
      write: false,
      rolldownOptions: { input, output: config.default.vite.build.rolldownOptions.output },
    },
  });
  const chunks = (Array.isArray(result) ? result : [result])
    .flatMap((r) => r.output)
    .filter((c) => c.type === 'chunk');
  const ids = (c: Chunk): string[] =>
    c.moduleIds
      .filter((id) => !id.startsWith('\0'))
      .map((id) => relative(REPO, id.replace(/\?.*$/, '')))
      .sort();
  // The panel of the inspector and compare mode are the two other chunks that are no page script:
  // their hooks load them.
  const shared = chunks.filter((c) => !c.isEntry);
  assert.deepEqual(shared.map((c) => c.name).sort(), ['inspect-panel', 'mode', 'player']);
  const player = shared.find((c) => c.name === 'player');
  assert.ok(player !== undefined);
  assert.deepEqual(
    ids(player).filter((id) => id.endsWith('.ts')),
    [...SHARED].sort(),
  );
  const panel = shared.find((c) => c.name === 'inspect-panel');
  assert.ok(panel !== undefined);
  assert.deepEqual(ids(panel), [
    'packages/player/src/inspect/content.ts',
    'packages/player/src/inspect/panel.ts',
    'packages/player/src/inspect/view.ts',
    'packages/site/src/player/inspect-panel.ts',
  ]);
  // INS-36: the ceiling of the panel script, in gzip at level 9 as the size check counts it.
  assert.ok(gzipSync(panel.code, { level: 9 }).length <= 6_000, 'the panel script is over 6,000 B');
  const compare = shared.find((c) => c.name === 'mode');
  assert.ok(compare !== undefined);
  assert.deepEqual(ids(compare), [
    'packages/player/src/compare/clock.ts',
    'packages/player/src/compare/designs.ts',
    'packages/player/src/compare/mode.ts',
    'packages/player/src/compare/strip.ts',
  ]);
  // lib/plain-import.ts: a plain `import()`, with nothing of Vite's preload helper on the page.
  for (const file of Object.keys(LAZY)) {
    const hook = chunks.find((c) => c.moduleIds.some((id) => id.endsWith(file)));
    assert.match(hook?.code ?? '', /\bimport\(["'`]\.\/[\w./-]+["'`]\)/, file);
  }
  for (const c of chunks) {
    assert.doesNotMatch(c.code, /modulepreload|vite:preloadError|__vite__mapDeps/, c.name);
  }
  const shell = chunks.find((c) => c.moduleIds.some((id) => id.endsWith('src/scripts/shell.ts')));
  assert.ok(shell !== undefined);
  assert.deepEqual(ids(shell), [
    'packages/site/src/lib/theme.ts',
    'packages/site/src/scripts/shell.ts',
    'packages/site/src/scripts/theme-switch.ts',
    'packages/site/src/security/trusted-types.ts',
    'packages/site/src/sw/register.ts',
    'packages/site/src/sw/ui.ts',
  ]);
});

/** Runs no-rerun.ts against fake globals, once per case (a query string makes a fresh module). */
async function runStub(hash: string, ready: boolean) {
  const listeners: (() => void)[] = [];
  const note = {
    textContent: '',
    dataset: { msgNoRerun: 'This lesson cannot be re-run.' },
  };
  const g = globalThis as Record<string, unknown>;
  const saved = {
    document: g['document'],
    location: g['location'],
    addEventListener: g['addEventListener'],
  };
  g['document'] = {
    querySelector: (selector: string) =>
      ready && selector === '[data-state="ready"] > [data-player-notice]' ? note : null,
  };
  g['location'] = { hash };
  g['addEventListener'] = (_type: string, listener: () => void) => listeners.push(listener);
  try {
    await import(`../src/player/no-rerun.ts?case=${hash}-${String(ready)}`);
  } finally {
    Object.assign(g, saved);
  }
  return { note, listeners };
}

void test('a page that cannot re-run says so for a link that carries a run, and only then', async () => {
  assert.equal(
    (await runStub('#v=1&seed=43', true)).note.textContent,
    'This lesson cannot be re-run.',
  );
  assert.equal((await runStub('#step-reply', true)).note.textContent, '');
  assert.equal((await runStub('', true)).note.textContent, '');
  // A mount that failed to load shows nothing.
  assert.equal((await runStub('#v=1&seed=43', false)).note.textContent, '');
  // And it listens for a link pasted into the same tab.
  assert.equal((await runStub('#v=1', true)).listeners.length, 1);
});
