// `pnpm csp:check` (P0-51): the scan of the built site that backs the meta CSP. It is independent of
// check-dist: a page or file that passes one must still pass this. It reads dist/ and reports:
//  - the CSP meta tag: exactly one, first in <head> after the charset, equal to the policy for the
//    page type (so 'wasm-unsafe-eval' is on lesson pages and off the catalogue);
//  - no inline script, <style>, style attribute or event handler, and no URL off this site;
//  - SRI on every script, stylesheet and modulepreload tag, equal to the manifest digest;
//  - the manifest: every file in dist/ listed with a matching hash, nothing listed that is missing;
//  - WASM fetches, dynamic imports and workers in built scripts, each with a literal target that
//    is in the manifest, except the pinned variable calls of the simulation loader's chunk (#145)
//    and the pinned call sites of the shell script's chunk, which registers the worker (P0-84);
//  - every module reference (data-wasm-src): same-site, a .wasm file in the manifest, with the
//    manifest's digest, on a page type that may compile WASM (#145);
//  - the generated `_headers` file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import { allowsWasm, metaPolicy, pageTypeOf, type PageType } from './csp.ts';
import { distPathOf, listFiles, MANIFEST_NAME, sri, type Manifest } from './manifest.ts';

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

const ORIGIN = 'https://site.invalid';
const URL_ATTRIBUTES = new Set(['src', 'href', 'xlink:href', 'poster', 'data', 'action', 'srcset']);

const attrOf = (el: Element, name: string): string | undefined =>
  el.attrs.find((a) => (a.prefix ? `${a.prefix}:${a.name}` : a.name) === name)?.value;

function walk(node: Node, out: Element[] = []): Element[] {
  if ('tagName' in node) out.push(node);
  if ('childNodes' in node) for (const c of node.childNodes) walk(c, out);
  return out;
}

const textOf = (node: Node): string =>
  node.nodeName === '#text' && 'value' in node
    ? node.value
    : 'childNodes' in node
      ? node.childNodes.map(textOf).join('')
      : '';

/** Problems common to HTML pages and SVG files: inline code and style, handlers, off-site URLs. */
function scanElements(all: readonly Element[], page: string, base: string): string[] {
  const out: string[] = [];
  const here = `${ORIGIN}/${page}`;
  for (const el of all) {
    const tag = el.tagName;
    if (tag === 'style') out.push('has an inline <style>');
    if (tag === 'script' && (attrOf(el, 'src') === undefined || textOf(el).trim() !== '')) {
      out.push('has an inline <script>');
    }
    for (const a of el.attrs) {
      const name = a.prefix ? `${a.prefix}:${a.name}` : a.name;
      if (name === 'style') out.push(`<${tag}> has a style attribute`);
      if (/^on/i.test(name)) out.push(`<${tag}> has an event handler ${name}`);
      if (!URL_ATTRIBUTES.has(name) || (tag === 'a' && name === 'href')) continue;
      for (const part of name === 'srcset' ? a.value.split(',') : [a.value]) {
        const value = part.trim().split(/\s+/)[0] ?? '';
        let url: URL | undefined;
        try {
          url = new URL(value, here);
        } catch {
          // An unparsable URL fails below.
        }
        // A fragment-only reference (#id) stays in the document.
        if (url !== undefined && url.origin === ORIGIN && distPathOf(url.pathname, base) !== null)
          continue;
        out.push(`<${tag}> ${name} loads ${JSON.stringify(value)}, which is not on this site`);
      }
    }
  }
  return out;
}

// The baseline, written out here and not derived from csp.ts, so a change to the builder that
// widens the policy still fails the check. Each directive must appear once with exactly this value.
const PINNED: Readonly<Record<string, string>> = {
  'default-src': "'self'",
  'style-src': "'self'",
  'img-src': "'self' data:",
  'font-src': "'self'",
  'connect-src': "'self'",
  'object-src': "'none'",
  'base-uri': "'self'",
  'form-action': "'none'",
  'require-trusted-types-for': "'script'",
  'trusted-types': 'sda-sw',
};

/** Problems with the policy text of a page: pinned directives, script-src and no extras. */
export function checkPolicy(policy: string, type: PageType): string[] {
  const out: string[] = [];
  const seen = new Map<string, string>();
  for (const part of policy.split(';')) {
    const [name = '', ...values] = part.trim().split(/\s+/);
    if (name === '') continue;
    if (seen.has(name)) out.push(`CSP repeats ${name}`);
    seen.set(name, values.join(' '));
  }
  const script = allowsWasm(type) ? "'self' 'wasm-unsafe-eval'" : "'self'";
  const wanted = { ...PINNED, 'script-src': script };
  for (const [name, value] of Object.entries(wanted)) {
    if (seen.get(name) !== value) out.push(`CSP ${name} is not ${JSON.stringify(value)}`);
  }
  for (const name of seen.keys()) {
    if (!(name in wanted)) out.push(`CSP has the directive ${name}, which is not in the baseline`);
  }
  if (/unsafe-inline|unsafe-eval|\*|https?:/.test(policy.replace("'wasm-unsafe-eval'", ''))) {
    out.push('CSP holds unsafe-inline, unsafe-eval, a wildcard or an origin');
  }
  return out;
}

/** Every problem on one built HTML page. */
export function checkHtml(html: string, page: string, manifest: Manifest, base: string): string[] {
  const out: string[] = [];
  const doc = parse(html);
  const all = walk(doc);
  const head = all.find((el) => el.tagName === 'head');
  const children = (head?.childNodes ?? []).filter((n): n is Element => 'tagName' in n);
  const charsetAt = children.findIndex((el) => attrOf(el, 'charset') !== undefined);
  const metas = all.filter(
    (el) =>
      el.tagName === 'meta' &&
      attrOf(el, 'http-equiv')?.toLowerCase() === 'content-security-policy',
  );
  const type = pageTypeOf(page);
  const expected = metaPolicy(type);
  if (metas.length !== 1) {
    out.push(`has ${String(metas.length)} CSP meta tags, expected exactly one`);
  } else {
    const meta = metas[0];
    if (meta === undefined || charsetAt < 0 || children[charsetAt + 1] !== meta) {
      out.push('CSP meta tag is not the first element in <head> after the charset');
    }
    const policy = meta === undefined ? undefined : attrOf(meta, 'content');
    if (policy !== expected) {
      out.push(`CSP is not the ${type} policy: ${JSON.stringify(policy)}`);
    }
    if (policy !== undefined) out.push(...checkPolicy(policy, type));
  }
  out.push(...scanElements(all, page, base));
  for (const el of all) {
    const isScript = el.tagName === 'script' && attrOf(el, 'src') !== undefined;
    const rels = (attrOf(el, 'rel') ?? '').toLowerCase().split(/\s+/);
    const isLink =
      el.tagName === 'link' && (rels.includes('stylesheet') || rels.includes('modulepreload'));
    if (!isScript && !isLink) continue;
    const value = attrOf(el, isScript ? 'src' : 'href') ?? '';
    const target = distPathOf(new URL(value, `${ORIGIN}/${page}`).pathname, base);
    const listed = target === null ? undefined : manifest.files[target];
    if (listed === undefined) out.push(`<${el.tagName}> ${value} is not in the manifest`);
    else if (attrOf(el, 'integrity') !== listed) {
      out.push(`<${el.tagName}> ${value} has no SRI, or one that differs from the manifest`);
    }
  }
  out.push(...checkModuleRefs(all, page, manifest, base, type));
  return out;
}

// A WASM module reference (#145). The build writes it on the player mount as data-wasm-src, with
// the bundle's SRI digest in data-wasm-integrity, and the loader compiles only bytes with that
// digest. Any other attribute whose value names a .wasm file is a reference that carries no
// digest, so it fails.
const WASM_REF = /^\S*\.wasm(?:[?#]\S*)?$/i;

/** Problems with the module references of one page. */
function checkModuleRefs(
  all: readonly Element[],
  page: string,
  manifest: Manifest,
  base: string,
  type: PageType,
): string[] {
  const out: string[] = [];
  for (const el of all) {
    for (const a of el.attrs) {
      const name = a.prefix ? `${a.prefix}:${a.name}` : a.name;
      if (name !== 'data-wasm-src') {
        if (WASM_REF.test(a.value.trim())) {
          out.push(`<${el.tagName}> ${name} names a WASM file outside data-wasm-src`);
        }
        continue;
      }
      const ref = `module reference ${JSON.stringify(a.value)}`;
      if (!allowsWasm(type)) out.push(`${ref} is on a ${type} page, which may not compile WASM`);
      let url: URL | undefined;
      try {
        url = new URL(a.value, `${ORIGIN}/${page}`);
      } catch {
        // Fails below.
      }
      const target =
        url !== undefined && url.origin === ORIGIN ? distPathOf(url.pathname, base) : null;
      if (url === undefined || target === null) {
        out.push(`${ref} is not on this site`);
        continue;
      }
      if (!target.endsWith('.wasm') || url.search !== '' || url.hash !== '') {
        out.push(`${ref} is not a .wasm file`);
        continue;
      }
      const listed = manifest.files[target];
      if (listed === undefined) out.push(`${ref} is not in the manifest`);
      else if (attrOf(el, 'data-wasm-integrity') !== listed) {
        out.push(`${ref} has no digest, or one that differs from the manifest`);
      }
    }
  }
  return out;
}

/** Every problem in a standalone SVG: script, style, handlers, style attributes, off-site URLs. */
export function checkSvgFile(svg: string, base: string): string[] {
  return scanElements(walk(parseFragment(svg)), 'x.svg', base);
}

// A load by a built script. Strict loaders (dynamic import, worker, streaming WASM) must name a
// string literal that is in the manifest. A service worker registration may name a variable, since
// its URL comes from the base path, but then the worker file must be in the manifest. In sw.js
// (LENIENT_FILES), fetch() and new URL() also take variables, and a literal fails only when it
// names another origin or a file that is not in the manifest.
const LOADERS =
  /\b(import|new\s+Worker|new\s+SharedWorker|instantiateStreaming|serviceWorker\.register|fetch|new\s+URL)\s*\(\s*([^,)]*)/g;
const LENIENT = new Set(['fetch', 'new URL']);
// Only the worker may pass any number of variables to fetch() and new URL(): it handles requests.
// It is the one file the worker integration writes at the root of dist/, never a bundler chunk.
// The page script that registers it is matched by content (SHELL_SIGNATURE), never by file name.
// Everywhere else the strict rule applies. connect-src 'self' is the runtime backstop.
const LENIENT_FILES = /^sw\.js$/;
const SAME_SITE = /^(?![a-z][a-z0-9+.-]*:|\/\/)/i;

// The simulation loader (packages/player/src/wasm/loader.ts, #145) takes the bundle's address
// from the page, so its fetch() and new URL() have variable targets. The checker recognises the
// chunk that holds it by content, never by file name: every string of LOADER_SIGNATURE must be
// in it, and only one chunk of the build may carry them. In that chunk, and only there, at most
// LOADER_CALLS variable targets of each kind pass; one more fails. The counts are those of the
// built loader: two new URL() (the address, resolved on the page's origin, and the origin
// itself) and no fetch(): the loader's own fetch is held in a variable, which the scan cannot
// see, so the runtime digest check and connect-src 'self' are its controls (docs/security/
// csp.md, known gaps). Literal targets keep the strict rule, and import(), workers and
// instantiateStreaming stay strict everywhere.
const LOADER_SIGNATURE: readonly string[] = [
  'the simulation module is not on this site',
  'the simulation module has no digest',
  'the simulation module does not match its digest',
];
const LOADER_CALLS: Readonly<Record<string, number>> = { 'new URL': 2, fetch: 0 };

// The shell script (src/scripts/shell.ts, P0-84) registers the service worker: it reads
// version.json from the base path, resolves the worker URL against the page in the sda-sw guard
// and compares registration scopes, so its fetch() and new URL() have variable targets. Like the
// loader, its chunk is recognised by content, never by file name: every string of SHELL_SIGNATURE
// must be in it (they come from src/sw/register.ts and src/security/trusted-types.ts), and only
// one chunk of the build may carry them. In that chunk a variable target passes only at a call
// site of SHELL_SITES, and each site holds exactly one call. A new call fails, and so does a call
// that replaces a pinned one, so the pin is reviewed whenever the shell changes. A site is matched
// from the call itself, with any identifier, since the bundler renames them. Literal targets keep
// the strict rule.
const SHELL_SIGNATURE: readonly string[] = [
  'is not the service worker URL',
  'controllerchange',
  'updatefound',
];
const SHELL_SITES: readonly { readonly name: string; readonly at: RegExp }[] = [
  // swScriptUrlGuard: the allowed URL, then the input of the policy.
  { name: 'the allowed worker URL', at: /new URL\([\w$]+,[\w$]+\)\.href;return [\w$]+=>/y },
  { name: 'the worker URL to vet', at: /new URL\([\w$]+,[\w$]+\)\.href!==/y },
  // retire(): the scope of a registration.
  {
    name: 'the registration scope',
    at: /new URL\([\w$]+\.scope,([`"'])https:\/\/site\.invalid\1\)\.pathname/y,
  },
  // The loader that ui.ts gives to isKilled(), which reads version.json.
  { name: 'the version.json read', at: /(?<=\(([\w$]+),([\w$]+)\)=>[\w$]+\.)fetch\(\1,\2\)/y },
];

/** Whether a built script is the chunk of the shell script, which registers the worker. */
export function isShellChunk(js: string): boolean {
  return SHELL_SIGNATURE.every((s) => js.includes(s));
}

/** Whether a built script is the simulation loader's chunk, by its content. */
export function isLoaderChunk(js: string): boolean {
  return LOADER_SIGNATURE.every((s) => js.includes(s));
}

// In a script, a module reference is a load (fetch, new URL, import, worker, streaming compile)
// whose literal target names a .wasm file. It can carry no digest, so it fails: the address and
// the digest of a bundle come from the page. A .wasm name that nothing loads, such as an entry of
// the worker's precache list, is not a reference.
const WASM_FILE = /\.wasm(?:[?#].*)?$/i;

/** Problems with what a built script loads. `file` is its dist/ path. */
export function checkScript(js: string, file: string, manifest: Manifest, base: string): string[] {
  const out: string[] = [];
  const lenient = LENIENT_FILES.test(file);
  const loader = isLoaderChunk(js);
  const shell = isShellChunk(js);
  if (loader && shell) out.push("carries both the loader's and the shell's signature");
  const pins = loader ? LOADER_CALLS : undefined;
  const sites = new Set<string>();
  const used = new Map<string, number>();
  for (const m of js.matchAll(LOADERS)) {
    const kind = (m[1] ?? '').replace(/\s+/g, ' ');
    const arg = (m[2] ?? '').trim();
    const literal = /^(["'`])([^"'`$]*)\1$/.exec(arg)?.[2];
    if (literal === undefined) {
      if (lenient && LENIENT.has(kind)) continue;
      const pinned = pins?.[kind];
      if (pinned !== undefined) {
        const count = (used.get(kind) ?? 0) + 1;
        used.set(kind, count);
        if (count <= pinned) continue;
        out.push(
          `${kind}(${arg}) is variable target ${String(count)} in the loader, over ${String(pinned)}`,
        );
        continue;
      }
      if (shell && !loader && LENIENT.has(kind)) {
        const site = SHELL_SITES.find(({ name, at }) => {
          at.lastIndex = m.index;
          return !sites.has(name) && at.test(js);
        });
        if (site === undefined)
          out.push(`${kind}(${arg}) is not at a pinned call site of the shell`);
        else sites.add(site.name);
        continue;
      }
      if (kind === 'serviceWorker.register' && manifest.files['sw.js'] !== undefined) continue;
      out.push(`${kind}(${arg}) has a target that is not a string literal`);
      continue;
    }
    if (WASM_FILE.test(literal)) {
      out.push(`${kind}(${literal}) names a WASM file; only the page may name a bundle`);
      continue;
    }
    if (lenient && LENIENT.has(kind) && SAME_SITE.test(literal) && !/\.[a-z0-9]+$/i.test(literal))
      continue;
    // A relative path starts at the script, and the script is under the base path of the site.
    const url = new URL(literal, `${ORIGIN}${base.replace(/\/+$/, '')}/${file}`);
    const target = url.origin === ORIGIN ? distPathOf(url.pathname, base) : null;
    if (target === null || manifest.files[target] === undefined) {
      out.push(`${kind}(${literal}) loads something not in the manifest`);
    }
  }
  // The shell's pin is exact: a missing call means the shell changed, and the pin with it.
  if (shell && !loader) {
    for (const { name } of SHELL_SITES) {
      if (!sites.has(name)) out.push(`the shell has no call at the pinned site: ${name}`);
    }
  }
  return out;
}

/** Every problem in dist/. Empty when the build passes. */
export function checkDist(dist: string, base = '/'): string[] {
  const out: string[] = [];
  let manifest: Manifest;
  try {
    manifest = JSON.parse(readFileSync(join(dist, MANIFEST_NAME), 'utf8')) as Manifest;
  } catch {
    return [`${MANIFEST_NAME}: missing or unreadable; run the site build first`];
  }
  const files = listFiles(dist).filter((p) => p !== MANIFEST_NAME);
  for (const path of files) {
    const listed = manifest.files[path];
    if (listed === undefined) out.push(`${path}: not in the manifest`);
    else if (sri(readFileSync(join(dist, path))) !== listed) {
      out.push(`${path}: differs from the manifest (changed after the build)`);
    }
  }
  for (const path of Object.keys(manifest.files)) {
    if (!files.includes(path)) out.push(`${path}: in the manifest but missing from dist/`);
  }
  const loaders = files.filter(
    (p) => p.endsWith('.js') && isLoaderChunk(readFileSync(join(dist, p), 'utf8')),
  );
  if (loaders.length > 1) {
    out.push(`${loaders.join(', ')}: more than one chunk carries the loader's signature`);
  }
  const shells = files.filter(
    (p) => p.endsWith('.js') && isShellChunk(readFileSync(join(dist, p), 'utf8')),
  );
  if (shells.length > 1) {
    out.push(`${shells.join(', ')}: more than one chunk carries the shell's signature`);
  }
  for (const path of files) {
    const text = (): string => readFileSync(join(dist, path), 'utf8');
    let problems: string[] = [];
    if (path.endsWith('.html')) problems = checkHtml(text(), path, manifest, base);
    else if (path.endsWith('.svg')) problems = checkSvgFile(text(), base);
    else if (path.endsWith('.js')) problems = checkScript(text(), path, manifest, base);
    for (const p of problems) out.push(`${path}: ${p}`);
  }
  if (!files.includes('_headers')) out.push('_headers: missing');
  return out;
}
