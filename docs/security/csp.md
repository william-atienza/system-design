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

The code uses no HTML sink, so the default policy list is empty (`trusted-types 'none'`) and every string sink throws in browsers that support it. A task that needs a sink adds one named policy to `src/security/trusted-types.ts`, under review. Wildcards are refused.

## Checks

`pnpm csp:check` (`tools/csp-check/check.mjs`) scans `packages/site/dist` and fails on:

- a missing, duplicate, misplaced or wrong CSP meta tag (the baseline directives are pinned in `check.ts`, independent of `csp.ts`, so widening the builder alone fails), or `'wasm-unsafe-eval'` on the wrong page type;
- an inline script, an inline `<style>`, a `style=` attribute or an inline event handler in a page or an SVG;
- a URL off this site in a script, stylesheet, image, icon or similar tag;
- a missing or wrong SRI value, or an asset that is not in the manifest;
- a file whose hash differs from the manifest (a change after the build), or a file not listed;
- a built script that loads a worker, a dynamic import, a WASM file or another fetch with a target that is not a string literal, or not in the manifest.

`pnpm --filter site build` runs it after `check-dist`. `check-dist` also checks the bytes of every file by kind. Text files (html, css, svg, js, mjs, json, txt, webmanifest and `_headers`) must be plain UTF-8: no UTF-16 or UTF-32 byte-order mark, no NUL byte and no invalid sequence. Binary files (woff2, wasm, png, ico) must start with their magic bytes. Any other file kind fails until a reviewer adds it. It also pins the `xmlns` of a standalone SVG (issue #88).

The browser test `packages/site/e2e/security/csp.spec.ts` fails on any `securitypolicyviolation` event. It runs under `pnpm e2e` once P0-43 adds the Playwright runner.

## Portable headers

The build writes `dist/_headers` (Netlify and Cloudflare Pages syntax). It repeats the policy per page, adds `frame-ancestors 'none'`, and sets `Referrer-Policy`, `X-Content-Type-Options`, `Cross-Origin-Opener-Policy` and `Permissions-Policy`. It has one block per page and no `/*` rule, because such hosts merge matching blocks and two CSP headers would intersect, which would cancel `'wasm-unsafe-eval'` on lesson pages.

## Service worker

The worker (`dist/sw.js`, P0-33) runs under `script-src 'self'` and uses no `eval`. `version.json` and `sw.js` are in the manifest. A page script that registers the worker may name a variable URL; `csp:check` then requires `sw.js` in the manifest. The worker never caches an opaque or cross-origin response.

## Known gaps

- `frame-ancestors`, `report-uri`, `report-to` and `sandbox` do not work in a meta tag. GitHub Pages therefore gives no clickjacking protection and no violation reports. The `_headers` file closes this on hosts that read it.
- A meta policy applies only to content parsed after the tag. A script that runs before it cannot exist, because the tag is first.
- `X-Content-Type-Options` and `Permissions-Policy` cannot be set by meta tag, so they apply only through `_headers`.
- Trusted Types is not supported in every browser. Where it is missing, the rest of the policy still holds.
- The scan of built scripts is a pattern match, not a proof. It rejects a load whose target is not a string literal, and a reviewer reads any new loader.
- The browser test needs a runner that P0-43 delivers. Until then the static checks and `test/csp.test.ts` stand in for it.
