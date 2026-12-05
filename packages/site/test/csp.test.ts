// The meta CSP, SRI, manifest check and Trusted Types (P0-51), including the negative tests of the
// task spec: each violation must fail the check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { headerPolicy, headersFile, metaPolicy, pageTypeOf } from '../src/security/csp.ts';
import { swScriptUrlGuard, trustedTypesDirective } from '../src/security/trusted-types.ts';
import { secure } from '../src/security/integration.ts';
import { buildManifest, distPathOf, MANIFEST_NAME, sri } from '../src/security/manifest.ts';
import {
  checkDist,
  checkHtml,
  checkPolicy,
  checkScript,
  checkSvgFile,
  isLoaderChunk,
} from '../src/security/check.ts';

const JS = new TextEncoder().encode('console.log(1);\n');
const CSS = new TextEncoder().encode('body{margin:0}\n');
const read = (p: string): Uint8Array => (p.endsWith('.css') ? CSS : JS);
const manifest = {
  version: 1 as const,
  files: { '_astro/a.js': sri(JS), '_astro/a.css': sri(CSS), 'b/x.wasm': sri(JS) },
};
const RAW =
  '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>T</title>' +
  '<script src="/_astro/a.js"></script><link rel="stylesheet" href="/_astro/a.css"></head>' +
  '<body><main>x</main></body></html>';

void test('page types: lessons and search may compile WASM, the catalogue may not', () => {
  assert.equal(pageTypeOf('en/lessons/toy/index.html'), 'lesson');
  assert.equal(pageTypeOf('en/search/index.html'), 'search');
  assert.equal(pageTypeOf('en/index.html'), 'static');
  assert.match(metaPolicy('lesson'), /script-src 'self' 'wasm-unsafe-eval'/);
  assert.doesNotMatch(metaPolicy('static'), /wasm-unsafe-eval/);
});

void test('the baseline policy has no unsafe keyword, no origin and no header-only directive', () => {
  for (const type of ['static', 'lesson', 'search'] as const) {
    const policy = metaPolicy(type);
    assert.doesNotMatch(policy.replace("'wasm-unsafe-eval'", ''), /unsafe|https?:|\*/);
    assert.doesNotMatch(policy, /frame-ancestors|report-uri|sandbox/);
    for (const d of [
      "default-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'none'",
    ]) {
      assert.ok(policy.includes(d), d);
    }
    assert.ok(policy.includes("require-trusted-types-for 'script'"));
    assert.ok(policy.includes('trusted-types sda-sw'));
  }
  assert.ok(headerPolicy('static').endsWith("frame-ancestors 'none'"));
});

void test('Trusted Types: one named policy (sda-sw), never a wildcard', () => {
  assert.equal(trustedTypesDirective(), 'trusted-types sda-sw');
  assert.equal(trustedTypesDirective([]), "trusted-types 'none'");
  assert.equal(trustedTypesDirective(['sda-excerpt']), 'trusted-types sda-excerpt');
  assert.throws(() => trustedTypesDirective(['*']));
  assert.throws(() => trustedTypesDirective(["a'b"]));
});

void test('_headers gives each page its own block and never a catch-all rule', () => {
  const text = headersFile([
    { url: '/en/lessons/x/', type: 'lesson' },
    { url: '/en/', type: 'static' },
  ]);
  assert.doesNotMatch(text, /^\/\*/m);
  assert.equal(text.match(/wasm-unsafe-eval/g)?.length, 1);
});

void test('secure() puts the meta right after the charset and adds SRI', () => {
  const out = secure(RAW, 'en/index.html', '/', read);
  assert.match(out, /<meta charset="utf-8"><meta http-equiv="content-security-policy"/);
  assert.match(out, /<script src="\/_astro\/a\.js" integrity="sha384-[^"]+"><\/script>/);
  assert.match(out, /<link rel="stylesheet" href="\/_astro\/a\.css" integrity="sha384-[^"]+">/);
  assert.deepEqual(checkHtml(out, 'en/index.html', manifest, '/'), []);
});

void test('secure() refuses a page with no charset meta, and a tag off the site', () => {
  assert.throws(() => secure('<html><head><title>x</title></head></html>', 'a.html', '/', read));
  const off = RAW.replace('/_astro/a.js', 'https://example.com/x.js');
  assert.throws(() => secure(off, 'a.html', '/', read), /off this site/);
});

void test('a lesson page carries wasm-unsafe-eval and the catalogue does not', () => {
  const lesson = secure(RAW, 'en/lessons/x/index.html', '/', read);
  const catalogue = secure(RAW, 'en/index.html', '/', read);
  assert.match(lesson, /wasm-unsafe-eval/);
  assert.doesNotMatch(catalogue, /wasm-unsafe-eval/);
  assert.ok(checkHtml(catalogue, 'en/lessons/x/index.html', manifest, '/').length > 0);
});

// [name, change to a good page]. Each must fail the check.
const secured = secure(RAW, 'en/index.html', '/', read);
const NEGATIVES: [string, (html: string) => string][] = [
  ['inline script', (h) => h.replace('</body>', '<script>alert(1)</script></body>')],
  ['inline style element', (h) => h.replace('</body>', '<style>a{}</style></body>')],
  ['style attribute', (h) => h.replace('<main>', '<main style="color:red">')],
  ['inline handler', (h) => h.replace('<main>', '<main onclick="x()">')],
  [
    'external script',
    (h) => h.replace('</body>', '<script src="https://example.com/x.js"></script></body>'),
  ],
  ['external image', (h) => h.replace('<main>', '<img src="//example.com/x.png"><main>')],
  ['missing SRI', (h) => h.replace(/ integrity="[^"]+"/, '')],
  ['wrong SRI', (h) => h.replace(/integrity="sha384-./, 'integrity="sha384-B')],
  ['no CSP meta', (h) => h.replace(/<meta http-equiv[^>]+>/, '')],
  [
    'CSP not first after charset',
    (h) => {
      const meta = /<meta http-equiv[^>]+>/.exec(h)?.[0] ?? '';
      return h.replace(meta, '').replace('</head>', `${meta}</head>`);
    },
  ],
  ['unsafe-inline', (h) => h.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")],
  [
    'two CSP metas',
    (h) => h.replace('<title>', (secured.match(/<meta http-equiv[^>]+>/)?.[0] ?? '') + '<title>'),
  ],
  ['script not in manifest', (h) => h.replace('/_astro/a.js', '/_astro/zz.js')],
];
for (const [name, change] of NEGATIVES) {
  void test(`csp:check fails on ${name}`, () => {
    assert.ok(checkHtml(change(secured), 'en/index.html', manifest, '/').length > 0);
  });
}

void test('csp:check fails on a style attribute or script in an SVG', () => {
  const X = 'xmlns="http://www.w3.org/2000/svg"';
  assert.deepEqual(checkSvgFile(`<svg ${X}><rect/></svg>`, '/'), []);
  assert.ok(checkSvgFile(`<svg ${X}><rect style="fill:red"/></svg>`, '/').length > 0);
  assert.ok(checkSvgFile(`<svg ${X}><script>1</script></svg>`, '/').length > 0);
  assert.ok(checkSvgFile(`<svg ${X}><image href="https://example.com/x"/></svg>`, '/').length > 0);
});

void test('built scripts: literal same-site loads in the manifest pass, the rest fail', () => {
  const ok = 'fetch("/_astro/a.css");import("/_astro/a.js");new Worker("/_astro/a.js");';
  assert.deepEqual(checkScript(ok, '_astro/m.js', manifest, '/'), []);
  assert.ok(checkScript('fetch("https://example.com/a")', 'a.js', manifest, '/').length > 0);
  assert.ok(checkScript('import(name)', 'a.js', manifest, '/').length > 0);
  assert.ok(checkScript('new Worker("/nope.js")', 'a.js', manifest, '/').length > 0);
  assert.ok(checkScript('fetch("/no.wasm")', 'a.js', manifest, '/').length > 0);
  // A bundle in the manifest, named by a script: it carries no digest, so it fails (#145).
  assert.ok(checkScript('fetch("/b/x.wasm")', '_astro/m.js', manifest, '/').length > 0);
});

void test('the manifest check fails when a built asset is tampered with after the build', () => {
  const dist = mkdtempSync(join(tmpdir(), 'csp-'));
  try {
    mkdirSync(join(dist, '_astro'));
    writeFileSync(join(dist, '_astro', 'a.js'), JS);
    writeFileSync(join(dist, '_astro', 'a.css'), CSS);
    writeFileSync(
      join(dist, 'index.html'),
      secure(RAW, 'index.html', '/', (p) => readFileSync(join(dist, p))),
    );
    writeFileSync(join(dist, '_headers'), headersFile([{ url: '/', type: 'static' }]));
    writeFileSync(join(dist, MANIFEST_NAME), JSON.stringify(buildManifest(dist)));
    assert.deepEqual(checkDist(dist), []);

    writeFileSync(join(dist, '_astro', 'a.js'), 'alert(1)');
    assert.ok(checkDist(dist).some((p) => p.includes('differs from the manifest')));
    writeFileSync(join(dist, '_astro', 'a.js'), JS);
    assert.deepEqual(checkDist(dist), []);

    writeFileSync(join(dist, 'extra.js'), 'x');
    assert.ok(checkDist(dist).some((p) => p.includes('not in the manifest')));
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});

void test('distPathOf keeps to the base path on a / boundary', () => {
  assert.equal(distPathOf('/sda/_astro/a.js', '/sda/'), '_astro/a.js');
  assert.equal(distPathOf('/sdaevil/_astro/a.js', '/sda/'), null);
  assert.equal(distPathOf('/_astro/a.js', '/'), '_astro/a.js');
});

void test('csp:check pins the baseline independently of the builder', () => {
  assert.deepEqual(checkPolicy(metaPolicy('static'), 'static'), []);
  assert.deepEqual(checkPolicy(metaPolicy('lesson'), 'lesson'), []);
  const widen = (p: string, from: string, to: string): string => p.replace(from, to);
  const base = metaPolicy('static');
  for (const bad of [
    widen(base, "script-src 'self'", "script-src 'self' 'unsafe-eval'"),
    widen(base, "script-src 'self'", "script-src 'self' 'unsafe-inline'"),
    widen(base, "style-src 'self'", "style-src 'self' 'unsafe-inline'"),
    widen(base, "connect-src 'self'", "connect-src 'self' https://example.com"),
    widen(base, 'trusted-types sda-sw', 'trusted-types sda-sw x'),
    widen(base, 'trusted-types sda-sw', "trusted-types 'none'"),
    `${base}; frame-src *`,
    `${base}; script-src 'self'`,
    widen(base, "script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'"),
  ]) {
    assert.ok(checkPolicy(bad, 'static').length > 0, bad);
  }
  // 'unsafe-eval' in the policy of a lesson page fails too, though 'wasm-unsafe-eval' is allowed.
  const lesson = widen(
    metaPolicy('lesson'),
    "'wasm-unsafe-eval'",
    "'wasm-unsafe-eval' 'unsafe-eval'",
  );
  assert.ok(checkPolicy(lesson, 'lesson').length > 0);
});

void test('a wrong policy on a built page fails checkHtml even when it is the only change', () => {
  const widened = secured.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'");
  assert.ok(checkHtml(widened, 'en/index.html', manifest, '/').length > 0);
});

void test('the sda-sw guard accepts the exact worker URL and throws on anything else', () => {
  const guard = swScriptUrlGuard('/sda/sw.js', 'https://site.test/sda/en/');
  assert.equal(guard('/sda/sw.js'), '/sda/sw.js');
  assert.equal(guard('https://site.test/sda/sw.js'), 'https://site.test/sda/sw.js');
  for (const bad of [
    '/sw.js',
    '/sda/sw.js?x=1',
    '/sda/other.js',
    'https://evil.example/sda/sw.js',
    'data:text/javascript,1',
    '/sda/sw.js#a',
  ]) {
    assert.throws(() => guard(bad), TypeError, bad);
  }
});

void test('_headers has a narrow block for the worker script', () => {
  const text = headersFile([{ url: '/en/', type: 'static' }], '/sda/sw.js');
  assert.match(text, /^\/sda\/sw\.js\n {2}Content-Security-Policy: default-src 'self'\n/m);
});

void test('fetch() and new URL() with variables pass only in the worker and the registering script', () => {
  const variable = 'fetch(request);new URL(request.url);';
  assert.deepEqual(checkScript(variable, 'sw.js', manifest, '/'), []);
  assert.deepEqual(checkScript(variable, '_astro/UpdatePrompt.astro_x.AbC.js', manifest, '/'), []);
  assert.ok(checkScript('fetch(url)', '_astro/other.js', manifest, '/').length > 0);
  assert.ok(checkScript('new URL(u)', 'x.js', manifest, '/').length > 0);
  // A literal off the site still fails in the lenient files.
  assert.ok(checkScript('fetch("https://example.com/a")', 'sw.js', manifest, '/').length > 0);
});

void test('serviceWorker.register(variable) passes only when sw.js is in the manifest', () => {
  const code = 'navigator.serviceWorker.register(url,{scope:s})';
  const withWorker = { ...manifest, files: { ...manifest.files, 'sw.js': sri(JS) } };
  assert.deepEqual(checkScript(code, '_astro/m.js', withWorker, '/'), []);
  assert.ok(checkScript(code, '_astro/m.js', manifest, '/').length > 0);
});

// ---- #145: the verified module load ----

void test('LENIENT_FILES and LENIENT are unchanged: their source text is pinned', () => {
  const source = readFileSync(new URL('../src/security/check.ts', import.meta.url), 'utf8');
  const lines = source.split('\n');
  assert.ok(
    lines.includes(
      'const LENIENT_FILES = /^sw\\.js$|^_astro\\/(UpdatePrompt\\.[\\w.-]*|ui\\.[\\w-]+)\\.js$/;',
    ),
  );
  assert.ok(lines.includes("const LENIENT = new Set(['fetch', 'new URL']);"));
  assert.equal(source.match(/LENIENT_FILES =/g)?.length, 1);
  assert.equal(source.match(/LENIENT =/g)?.length, 1);
});

const BUNDLE = new TextEncoder().encode('\0asm bundle bytes');
const MODULE = '_astro/toy.AbCdEfGh12345678.wasm';
const withBundle = { ...manifest, files: { ...manifest.files, [MODULE]: sri(BUNDLE) } };
const LESSON = 'en/lessons/toy/index.html';
const mountOf = (src: string, integrity = sri(BUNDLE)): string =>
  `<div data-player-mount data-wasm-src="${src}" data-wasm-integrity="${integrity}"></div>`;
const lessonPage = (mount: string, page = LESSON): string =>
  secure(RAW.replace('<main>x</main>', `<main>${mount}</main>`), page, '/', read);

void test('a module reference on a lesson page, in the manifest with its digest, passes', () => {
  assert.deepEqual(checkHtml(lessonPage(mountOf(`/${MODULE}`)), LESSON, withBundle, '/'), []);
  // Under a base path, the reference carries the base.
  const sub = secure(
    RAW.replaceAll('/_astro/', '/sda/_astro/').replace(
      '<main>x</main>',
      `<main>${mountOf(`/sda/${MODULE}`)}</main>`,
    ),
    LESSON,
    '/sda/',
    read,
  );
  assert.deepEqual(checkHtml(sub, LESSON, withBundle, '/sda/'), []);
  // The same page whose reference leaves the base path fails.
  const outside = sub.replace(`/sda/${MODULE}`, `/${MODULE}`);
  assert.ok(checkHtml(outside, LESSON, withBundle, '/sda/').length > 0);
});

// [name, mount, page]. Each fails csp:check on its own.
const REF_NEGATIVES: [string, string, string][] = [
  ['another origin', mountOf(`https://example.com/${MODULE}`), LESSON],
  ['a protocol-relative URL', mountOf(`//example.com/${MODULE}`), LESSON],
  ['a file not in the manifest', mountOf('/_astro/toy.ZZZZZZZZZZZZZZZZ.wasm'), LESSON],
  ['a wrong digest', mountOf(`/${MODULE}`, sri(JS)), LESSON],
  ['no digest', `<div data-wasm-src="/${MODULE}"></div>`, LESSON],
  ['a static page', mountOf(`/${MODULE}`), 'en/index.html'],
  ['a file that is not .wasm', mountOf('/_astro/a.js', manifest.files['_astro/a.js']), LESSON],
  ['a query string', mountOf(`/${MODULE}?v=2`), LESSON],
  ['a reference outside data-wasm-src', `<a data-module="/${MODULE}">x</a>`, LESSON],
  ['a preload of the bundle', `<link rel="preload" href="/${MODULE}">`, LESSON],
];
for (const [name, mount, page] of REF_NEGATIVES) {
  void test(`csp:check fails on a module reference to ${name}`, () => {
    const html = lessonPage(mount, page);
    assert.ok(checkHtml(html, page, withBundle, '/').length > 0, name);
  });
}

// A built loader chunk, as esbuild writes it: the signature strings and its two variable
// new URL() calls (packages/player/src/wasm/loader.ts).
const LOADER_CHUNK =
  'class L{#a(e){let t;try{t=new URL(this.#e(e),this.#t)}catch{throw u("cross-origin","the simulation module has no valid address")}' +
  'if(t.origin!==new URL(this.#t).origin)throw u("cross-origin","the simulation module is not on this site");return t.href}' +
  'async #l(e){const n=this.#f();const r=this.#d(e);if(!D.test(r))throw u("bad-module","the simulation module has no digest");' +
  'const o=await n(this.#a(e),{credentials:"omit",redirect:"error",cache:"default"});' +
  'if(h!==r)throw u("bad-module","the simulation module does not match its digest")}}';
const CHUNK = '_astro/LessonPlayer.astro_astro_type_script_index_0_lang.AbCd1234.js';

void test('the loader chunk, recognised by content, passes with its pinned calls', () => {
  assert.ok(isLoaderChunk(LOADER_CHUNK));
  assert.deepEqual(checkScript(LOADER_CHUNK, CHUNK, withBundle, '/'), []);
  // The same chunk under any other name: recognition is by content, never by name.
  assert.deepEqual(checkScript(LOADER_CHUNK, '_astro/x.js', withBundle, '/'), []);
});

// [name, script, file]. Each fails csp:check on its own.
const LOADER_NEGATIVES: [string, string, string][] = [
  ['one extra variable fetch in the loader chunk', `${LOADER_CHUNK}fetch(e);`, CHUNK],
  ['one extra variable new URL in the loader chunk', `${LOADER_CHUNK}new URL(e);`, CHUNK],
  ['the same fetch in any other chunk', 'fetch(e);', '_astro/other.Ab12.js'],
  ['the same new URL in any other chunk', 'new URL(e);', '_astro/other.Ab12.js'],
  [
    "a chunk with the loader's file name but not its signature",
    'new URL(this.#e(e),this.#t);fetch(e);',
    CHUNK,
  ],
  [
    'a chunk with part of the signature',
    `"the simulation module is not on this site";new URL(e);`,
    '_astro/x.js',
  ],
  ['a variable import() in the loader chunk', `${LOADER_CHUNK}import(e);`, CHUNK],
  ['a variable worker in the loader chunk', `${LOADER_CHUNK}new Worker(e);`, CHUNK],
  [
    'a variable instantiateStreaming in the loader chunk',
    `${LOADER_CHUNK}WebAssembly.instantiateStreaming(e);`,
    CHUNK,
  ],
  ['a literal bundle fetch in the loader chunk', `${LOADER_CHUNK}fetch("/${MODULE}");`, CHUNK],
  [
    'a literal off-site new URL in the loader chunk',
    `${LOADER_CHUNK}new URL("https://x.test/");`,
    CHUNK,
  ],
];
for (const [name, js, file] of LOADER_NEGATIVES) {
  void test(`csp:check fails on ${name}`, () => {
    assert.ok(checkScript(js, file, withBundle, '/').length > 0, name);
  });
}

void test('a .wasm name that nothing loads, such as a precache entry, is not a reference', () => {
  const precache = `const C={"precache":["/${MODULE}","/_astro/a.js"]};fetch(new Request(p));`;
  assert.deepEqual(checkScript(precache, 'sw.js', withBundle, '/'), []);
});

void test('checkDist: a built lesson page with its bundle passes; tampering or a second loader fails', () => {
  const dist = mkdtempSync(join(tmpdir(), 'csp-wasm-'));
  try {
    mkdirSync(join(dist, '_astro'));
    mkdirSync(join(dist, 'en/lessons/toy'), { recursive: true });
    writeFileSync(join(dist, '_astro', 'a.js'), LOADER_CHUNK);
    writeFileSync(join(dist, '_astro', 'a.css'), CSS);
    writeFileSync(join(dist, MODULE), BUNDLE);
    const page = RAW.replace('<main>x</main>', `<main>${mountOf(`/${MODULE}`)}</main>`);
    writeFileSync(
      join(dist, LESSON),
      secure(page, LESSON, '/', (p) => readFileSync(join(dist, p))),
    );
    writeFileSync(
      join(dist, '_headers'),
      headersFile([{ url: '/en/lessons/toy/', type: 'lesson' }]),
    );
    const write = (): void => {
      writeFileSync(join(dist, MANIFEST_NAME), JSON.stringify(buildManifest(dist)));
    };
    write();
    assert.deepEqual(checkDist(dist), []);

    // The bundle changed after the build: its digest no longer matches the manifest.
    writeFileSync(join(dist, MODULE), new TextEncoder().encode('\0asm tampered'));
    assert.ok(checkDist(dist).some((p) => p.includes(MODULE)));
    writeFileSync(join(dist, MODULE), BUNDLE);
    assert.deepEqual(checkDist(dist), []);

    // A second chunk with the loader's signature fails, even listed in the manifest.
    writeFileSync(join(dist, '_astro', 'copy.js'), LOADER_CHUNK);
    write();
    assert.ok(checkDist(dist).some((p) => p.includes("loader's signature")));
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});
