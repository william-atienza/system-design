# Content Security Policy of the site

Status: active from P0-51. Owner: Senior Front-End Developer. Review: Maintainer and AppSec (sensitive path).

GitHub Pages cannot set response headers, so every page carries its policy in a `<meta http-equiv="content-security-policy">` tag. The tag is the first element in `<head>` after the charset, so it governs every later resource. The integration in `packages/site/src/security/integration.ts` adds it after the build, together with SRI. `packages/site/src/security/csp.ts` builds the policy.

## Policy per page type

Every page type has this baseline: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'`.

| Page type | Paths               | Difference from the baseline           |
| --------- | ------------------- | -------------------------------------- |
| static    | catalogue, redirect | none                                   |
| lesson    | `/<lang>/lessons/*` | `script-src` adds `'wasm-unsafe-eval'` |
| search    | `/<lang>/search/*`  | `script-src` adds `'wasm-unsafe-eval'` |

Lab routes (Phase 4) will add their own page type. The lab runner's iframe policy is out of scope here.

There is no `'unsafe-inline'`, no `'unsafe-eval'`, no nonce (the site is static) and no third-party origin. Scripts and styles are external hashed files. If a build ever needs an inline block, the fix is to make it external, or to add its build-time hash with review. `data:` is allowed for images only.

## Subresource integrity and the build manifest

The integration adds an `integrity` attribute (SHA-384) to every `<script src>`, `<link rel="stylesheet">` and `<link rel="modulepreload">`. It also writes `csp-manifest.json`, the digest of every other file in `dist/`, after the pages are final.

## Trusted Types

The code uses no HTML sink, so every string sink throws in browsers that support Trusted Types. The one policy is `sda-sw` (P0-33): Chromium treats `navigator.serviceWorker.register()` as a TrustedScriptURL sink, so the page registers through a policy whose `createScriptURL` accepts only the exact `<base>sw.js` URL and throws on anything else. A task that needs another sink adds one named policy to `src/security/trusted-types.ts`, under review. Wildcards are refused.

## Checks

`pnpm csp:check` (`tools/csp-check/check.mjs`) scans `packages/site/dist` and fails on:

- a missing, duplicate, misplaced or wrong CSP meta tag (the baseline directives are pinned in `check.ts`, independent of `csp.ts`, so widening the builder alone fails), or `'wasm-unsafe-eval'` on the wrong page type;
- an inline script, an inline `<style>`, a `style=` attribute or an inline event handler in a page or an SVG;
- a URL off this site in a script, stylesheet, image, icon or similar tag;
- a missing or wrong SRI value, or an asset that is not in the manifest;
- a file whose hash differs from the manifest (a change after the build), or a file not listed;
- a built script that loads a worker, a dynamic import, a WASM file or another fetch with a target that is not a string literal, or not in the manifest.
- a WASM module reference that is not verified (see "WASM module references" below).

`pnpm --filter site build` runs it after `check-dist`. `check-dist` also checks the bytes of every file by kind. Text files (html, css, svg, js, mjs, json, txt, webmanifest and `_headers`) must be plain UTF-8: no UTF-16 or UTF-32 byte-order mark, no NUL byte and no invalid sequence. Binary files (woff2, wasm, png, ico) must start with their magic bytes. Any other file kind fails until a reviewer adds it. It also pins the `xmlns` of a standalone SVG (issue #88).

The browser test `packages/site/e2e/security/csp.spec.ts` fails on any `securitypolicyviolation` event. It runs under `pnpm e2e`, with the accessibility suite.

## WASM module references

A lesson page may re-run its default scenario in WebAssembly (#145). The address of the bundle is build output: `pnpm wasm:build` writes `target/wasm/<module>.wasm` (the site's `prebuild` runs it), and the site build copies the bundle of each lesson page into `dist/_astro/<module>.<hash>.wasm`, named by the hash of its bytes (`src/player/wasm.ts`). The manifest lists it like every other file, and the service worker precaches it with the shell. The shell does not include the assets of the app screen pane and the predict card: the worker caches them on first use. The player mount carries the path, with the base path, in `data-wasm-src` and the bundle's SRI digest in `data-wasm-integrity`. The browser computes no part of the path.

`pnpm csp:check` verifies every reference. A `data-wasm-src` passes only when it is on this site and under the base path, names a `.wasm` file with no query or fragment, is in the manifest, carries in `data-wasm-integrity` the manifest's digest, and sits on a page type that may compile WASM (lesson and search). Any other attribute whose value names a `.wasm` file fails, and so does a load in a built script (`fetch`, `new URL`, `import`, a worker or `instantiateStreaming`) whose literal target is a `.wasm` file, because neither can carry a digest. A `.wasm` name that nothing loads, such as an entry of the worker's precache list, is not a reference.

The loader (`packages/player/src/wasm/loader.ts`) takes the address from the page, so its `new URL()` calls have variable targets. The check recognises the chunk that holds it by content, never by file name: the chunk must contain every string of the loader's signature (`LOADER_SIGNATURE` in `check.ts`), and only one chunk of the build may. In that chunk, and only there, the pinned number of variable targets passes: two `new URL()` (the address resolved on the page's origin, and the origin itself) and no `fetch()`. One more of either fails. Literal targets keep the strict rule, and `import()`, `new Worker()`, `new SharedWorker()` and `instantiateStreaming()` stay strict everywhere. `LENIENT_FILES` names `sw.js` only, and `test/csp.test.ts` pins its source text, so no bundler chunk is exempted by name.

At run time the loader fetches the bundle from the page's origin with no credentials and no redirect, reads at most 2 MiB, hashes the bytes with SHA-384 and compiles them only when the digest equals `data-wasm-integrity`. A mismatch is a `bad-module` failure: the page plays the prebuilt trace and says so in a polite live region under the player. Without `crypto.subtle` (an insecure origin) nothing is fetched.

The policy is unchanged: no new source, and `'wasm-unsafe-eval'` stays on lesson and search pages only.

## Portable headers

The build writes `dist/_headers` (Netlify and Cloudflare Pages syntax). It repeats the policy per page, adds `frame-ancestors 'none'`, and sets `Referrer-Policy`, `X-Content-Type-Options`, `Cross-Origin-Opener-Policy` and `Permissions-Policy`. It has one block per page and no `/*` rule, because such hosts merge matching blocks and two CSP headers would intersect, which would cancel `'wasm-unsafe-eval'` on lesson pages.

## Service worker

The worker (`dist/sw.js`, P0-33) runs under `script-src 'self'` and uses no `eval`. `version.json` and `sw.js` are in the manifest. `_headers` gives `/sw.js` its own block with `default-src 'self'`.

Kill switch: before registering, the page reads `version.json` with `no-store`; on `kill: true` it registers nothing and removes every registration and `sda-` cache. A running worker reads `version.json` on every page request. After the kill value it handles no request and stores nothing.

The scan of built scripts is strict everywhere, with three exceptions. The first is the simulation loader's chunk, recognised by content, with its pinned count of variable `new URL()` calls (see "WASM module references"). The second is the shell script's chunk (`src/scripts/shell.ts`, P0-84: theme switch, offline indicator, update prompt and service worker registration), also recognised by content, never by file name: it must contain every string of `SHELL_SIGNATURE` in `check.ts`, and only one chunk of the build may. A variable target passes only at a pinned call site (`SHELL_SITES` in `check.ts`): one `fetch()` (the `version.json` read) and three `new URL()` (the two of the `sda-sw` guard and the one that compares registration scopes). Each site holds exactly one call. A new call, a call in place of a pinned one and a missing call fail, so a variable load added to the theme switch or the offline indicator, which share the chunk, fails the check. Literal targets keep the strict rule there. The third: `fetch()` and `new URL()` may take any number of variables in `sw.js` (it handles requests). There, a variable passes, and a literal is checked only when it names another origin or a file with an extension that is not in the manifest. `connect-src 'self'` is the runtime backstop: the browser refuses any other origin. `serviceWorker.register()` may take a variable only when `sw.js` is in the manifest.

## Known gaps

- `frame-ancestors`, `report-uri`, `report-to` and `sandbox` do not work in a meta tag. GitHub Pages therefore gives no clickjacking protection and no violation reports. The `_headers` file closes this on hosts that read it.
- A meta policy applies only to content parsed after the tag. A script that runs before it cannot exist, because the tag is first.
- `X-Content-Type-Options` and `Permissions-Policy` cannot be set by meta tag, so they apply only through `_headers`.
- Trusted Types is not supported in every browser. Where it is missing, the rest of the policy still holds.
- The scan of built scripts is a pattern match, not a proof. Outside `sw.js`, the shell's chunk and the loader's chunk it rejects a load whose target is not a string literal; in `sw.js` variables pass to `fetch()` and `new URL()`, and in the shell's chunk only the pinned call sites pass, and in the loader's chunk only the pinned count. `connect-src 'self'` is the backstop. A reviewer reads any new loader.
- A `fetch()` held in a variable is not seen by the scan: the loader's own fetch is one (its built chunk shows no `fetch(` call at all). The runtime digest check and `connect-src 'self'` are the controls for it, and the pinned count of variable `new URL()` calls keeps the chunk from growing new loads unseen.
- The browser test (`e2e/security/csp.spec.ts`) runs in the `e2e` CI job on the preview build. It covers every page type, the WASM re-run of the toy lesson against its golden trace, and the tampered and blocked bundle.
- A script that a page loads later with `import()` has no SRI value. The payload inspector panel is one. `script-src 'self'` limits it to this site. `csp-manifest.json` lists its digest, but the browser does not check that digest.
