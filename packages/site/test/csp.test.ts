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
  const ok = 'fetch("/b/x.wasm");import("/_astro/a.js");new Worker("/_astro/a.js");';
  assert.deepEqual(checkScript(ok, '_astro/m.js', manifest, '/'), []);
  assert.ok(checkScript('fetch("https://example.com/a")', 'a.js', manifest, '/').length > 0);
  assert.ok(checkScript('import(name)', 'a.js', manifest, '/').length > 0);
  assert.ok(checkScript('new Worker("/nope.js")', 'a.js', manifest, '/').length > 0);
  assert.ok(checkScript('fetch("/no.wasm")', 'a.js', manifest, '/').length > 0);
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
